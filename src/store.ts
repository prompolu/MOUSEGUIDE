import { app, safeStorage } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';

// Small key-value file in the app's user-data folder: sign-in session and private zones.
// Encrypted with the OS key store (DPAPI on Windows, Keychain on macOS) whenever it is available.
const file = () => path.join(app.getPath('userData'), 'mouseguide.json');

let cache: Promise<Record<string, unknown>> | null = null;
let writing: Promise<void> = Promise.resolve();

async function load(): Promise<Record<string, unknown>> {
  let raw: string;
  try { raw = await fs.readFile(file(), 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') await keepAside(e); return {}; }
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.enc !== 'string') return parsed;
    return JSON.parse((await safeStorage.decryptStringAsync(Buffer.from(parsed.enc, 'base64'))).result);
  } catch (e) {
    await keepAside(e); // e.g. copied from another computer, or the Keychain was locked
    return {};
  }
}

// Never write over a file we couldn't read: a locked Keychain would otherwise wipe every chat and the sign-in.
// It is moved aside (still encrypted); if even that fails, nothing is saved this run.
let frozen = false;
async function keepAside(e: unknown) {
  const aside = `${file()}.unreadable-${Date.now()}`;
  console.error('settings unreadable, starting fresh; kept as', aside, (e as Error).message);
  await fs.rename(file(), aside).catch(() => { frozen = true; });
}

const all = () => (cache ??= load());

export async function get<T>(key: string): Promise<T | undefined> {
  return (await all())[key] as T | undefined;
}

export async function set(key: string, value: unknown): Promise<void> {
  const data = await all();
  if (value === undefined) delete data[key]; else data[key] = value;
  const json = JSON.stringify(data);
  writing = writing.then(async () => {
    if (frozen) throw new Error('the settings file could not be read or moved aside');
    const encrypt = await safeStorage.isAsyncEncryptionAvailable();
    // The real app never writes the session or chats readable: better unsaved than exposed.
    if (!encrypt && app.isPackaged && process.platform !== 'linux') throw new Error('no OS key store');
    // shortcut: plain text where the OS has no key store (Linux without a keyring), development only
    const body = encrypt ? JSON.stringify({ enc: (await safeStorage.encryptStringAsync(json)).toString('base64') }) : json;
    await fs.mkdir(path.dirname(file()), { recursive: true });
    const tmp = file() + '.tmp';
    await fs.writeFile(tmp, body, { mode: 0o600 }); // write-then-rename so a crash can't corrupt it
    await fs.rename(tmp, file());
  }).catch((e) => console.error('settings not saved', e));
  return writing;
}

// Forget everything of this account on this computer (account deletion).
export async function reset(): Promise<void> {
  await writing;
  const others = Object.entries(await all()).filter(([k]) => k.startsWith('account:')); // other accounts used here (chat.ts)
  cache = Promise.resolve({});
  await fs.rm(file(), { force: true });
  for (const [k, v] of others) await set(k, v);
}
