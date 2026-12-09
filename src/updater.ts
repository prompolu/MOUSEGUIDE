// Installs a new version from inside the app, so updates never pass through the browser (no "downloaded from the
// internet" block). Mac: keeps MouseGuide's signature (macOS keeps its permissions); a download is installed only if
// it is signed with the same MouseGuide certificate as the running app and is a newer version; then a small script
// swaps the app once this one has quit, and opens the new one. Windows: see installWindows.
import { app } from 'electron';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { appBundle, designatedRequirement, isNewer } from './core';
import { releaseSigned } from './signature';

const run = promisify(execFile);
const MAX_BYTES = 800_000_000;

let ready: Promise<{ bundle: string; requirement: string } | null> | null = null;
// Can this copy update itself? Signed with MouseGuide's certificate, installed (not running from the disk image),
// and in a folder it may write to.
export function selfUpdate() {
  ready ??= (async () => {
    if (process.platform !== 'darwin' || !app.isPackaged) return null;
    const bundle = appBundle(app.getPath('exe'));
    if (!bundle || bundle.startsWith('/Volumes/')) return null;
    try {
      await fs.access(path.dirname(bundle), fs.constants.W_OK);
      const { stdout, stderr } = await run('/usr/bin/codesign', ['-d', '-r-', bundle]);
      const requirement = designatedRequirement(`${stdout}\n${stderr}`);
      return requirement ? { bundle, requirement } : null;
    } catch { return null; }
  })();
  return ready;
}

// The swap, run by /bin/sh after this app quits: $1 pid, $2 installed app, $3 new app, $4 temporary folder.
// If the swap fails, the old app is put back. Paths are passed as arguments, never pasted into the script.
const SWAP = `
i=0; while kill -0 "$1" 2>/dev/null && [ $i -lt 300 ]; do sleep 0.2; i=$((i+1)); done
rm -rf "$2.old"
if mv "$2" "$2.old" && mv "$3" "$2"; then rm -rf "$2.old"; else [ -d "$2" ] || mv "$2.old" "$2"; fi
rm -rf "$4"
open "$2"
`;

// Downloads url to file (size-capped, with progress) and returns the file's SHA-256, hex.
async function download(url: string, file: string, onProgress: (pct: number) => void): Promise<string> {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15 * 60_000) });
  if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (total > MAX_BYTES) throw new Error('too_large');
  const hash = createHash('sha256');
  let got = 0, last = -1;
  const count = new Transform({
    transform(chunk, _enc, done) {
      got += chunk.length;
      if (got > MAX_BYTES) return done(new Error('too_large'));
      hash.update(chunk);
      const pct = total ? Math.floor((got / total) * 100) : 0;
      if (pct !== last) { last = pct; onProgress(pct); }
      done(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), count, createWriteStream(file));
  return hash.digest('hex');
}

// Windows: downloads the new installer, runs it only if it matches the SHA-256 GitHub published for it and carries
// MouseGuide's signature (signature.ts), silently over the installed app (same folder, settings kept), and the installer opens the new version when it's done.
// Downloaded by the app itself, not a browser, so Windows doesn't block it as "downloaded from the internet".
export async function installWindows(exe: { url: string; sha256: string; version: string; name: string; sig: string }, onProgress: (pct: number) => void): Promise<void> {
  if (process.platform !== 'win32' || !app.isPackaged) throw new Error('not_supported');
  if (!isNewer(exe.version, app.getVersion())) throw new Error('not_newer');
  const tmp = await fs.mkdtemp(path.join(app.getPath('temp'), 'MouseGuide-update-'));
  try {
    const file = path.join(tmp, `MouseGuide-Setup-${exe.version}.exe`);
    const sig = await fetch(exe.sig, { redirect: 'follow', signal: AbortSignal.timeout(30_000) });
    if (!sig.ok) throw new Error(`signature ${sig.status}`);
    const sum = await download(exe.url, file, onProgress);
    if (sum !== exe.sha256) throw new Error('bad_checksum');
    if (!releaseSigned(exe.name, sum, new Uint8Array((await sig.arrayBuffer()).slice(0, 4096)))) throw new Error('bad_signature');
    // electron-builder's installer: /S silent, --updated keeps the install folder, --force-run opens the app after.
    app.once('quit', () => spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref());
    app.quit();
  } catch (e) {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
    throw e;
  }
}

export async function install(zipUrl: string, onProgress: (pct: number) => void): Promise<void> {
  const self = await selfUpdate();
  if (!self) throw new Error('not_supported');
  // Same disk as the installed app, so the final move is instant and can't half-finish.
  const tmp = await fs.mkdtemp(path.join(path.dirname(self.bundle), '.MouseGuide-update-'));
  try {
    const zip = path.join(tmp, 'update.zip');
    await download(zipUrl, zip, onProgress);
    const out = path.join(tmp, 'unzipped');
    await run('/usr/bin/ditto', ['-x', '-k', zip, out]);
    await fs.rm(zip);
    const next = path.join(out, path.basename(self.bundle));
    const st = await fs.lstat(next);
    if (!st.isDirectory() || st.isSymbolicLink()) throw new Error('no_app');
    // The download must carry the same MouseGuide signature as this app, intact.
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', `-R=${self.requirement}`, next]);
    const { stdout: version } = await run('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', path.join(next, 'Contents', 'Info.plist')]);
    if (!isNewer(version.trim(), app.getVersion())) throw new Error('not_newer');
    spawn('/bin/sh', ['-c', SWAP, 'mouseguide-update', String(process.pid), self.bundle, next, tmp], { detached: true, stdio: 'ignore' }).unref();
    app.quit();
  } catch (e) {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
    throw e;
  }
}
