// Lemai must be gone after Quit, whenever it is asked: starts it and quits it many times, half of them while it is still
// starting and without Playwright, as for a user. Windows runs sometimes stayed for ever (December 2026).
// npm run build && node test/e2e/quit.cjs
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const LIMIT = 25_000; // the app's own helper (src/ending.ts) ends a stuck one after 10 s
const env = { ...process.env, MOUSEGUIDE_SUPABASE_URL: 'http://127.0.0.1:9', MOUSEGUIDE_SUPABASE_ANON_KEY: 'anon' };
const options = (home) => ({ exe: require(path.join(ROOT, 'node_modules', 'electron')), args: ['-r', path.join(__dirname, 'quit-hook.cjs'), ROOT, '--no-sandbox', '--use-mock-keychain', `--user-data-dir=${home}`] });

// What the stuck process is doing: its children, and what its threads wait for.
const inside = (pid) => (process.platform !== 'win32' ? '' : spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  `Get-CimInstance Win32_Process -Filter "ProcessId=${pid} or ParentProcessId=${pid}" | ForEach-Object { "$($_.ProcessId) $($_.Name) $(([regex]'--type=\\S+|--utility-sub-type=\\S+').Matches($_.CommandLine) -join ' ')" }; $p = Get-Process -Id ${pid}; "window: '$($p.MainWindowTitle)' answers: $($p.Responding)"; $p.Threads | Group-Object WaitReason | ForEach-Object { "$($_.Count) threads: $($_.Name)" }`], { encoding: 'utf8', timeout: 15_000 }).stdout ?? '');

async function once(name, start) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-quit-'));
  let out = '';
  const { child, quit } = await start(options(home), (d) => { out += d; });
  const t = Date.now();
  const gone = new Promise((r) => { if (child.exitCode !== null || child.signalCode) r(true); else child.once('exit', () => r(true)); });
  quit?.();
  const look = setTimeout(() => { out += inside(child.pid); }, quit ? 7000 : 11_000);
  const ok = await Promise.race([gone, new Promise((r) => setTimeout(() => r(false), LIMIT))]);
  clearTimeout(look);
  if (!ok) child.kill('SIGKILL');
  const ms = Date.now() - t;
  const slow = !ok || ms > (quit ? 7000 : 11_000);
  console.log(`${slow ? (ok ? 'SLOW ' : 'STUCK') : 'ok   '} ${name}: ${ms} ms${slow ? `\n${out.trim().split('\n').map((l) => `        ${l.trim()}`).join('\n')}` : ''}`);
  fs.rm(home, { recursive: true, force: true, maxRetries: 5 }, () => {});
  return { ok, slow };
}
const plain = (at) => once(at === 'bubble' ? 'asked as the bubble is ready' : `asked ${at} ms after it was ready`, async ({ exe, args }, hear) => {
  const child = spawn(exe, args, { env: { ...env, QUIT_AT: String(at) } });
  child.stdout.on('data', hear); child.stderr.on('data', hear);
  return { child };
});
const driven = (i) => once(`through Playwright, ${i}`, async ({ exe, args }, hear) => {
  const app = await electron.launch({ executablePath: exe, args, env, timeout: 60_000 });
  const child = app.process();
  child.stdout.on('data', hear); child.stderr.on('data', hear);
  await app.evaluate(({ app: a }) => a.whenReady().then(() => true));
  return { child, quit: () => { app.close().catch(() => {}); } };
});

(async () => {
  const todo = [0, 25, 50, 100, 150, 200, 300, 400, 600, 900, 1300, 2000].flatMap((at, i) => [() => plain(at), () => driven(i + 1)]);
  todo.unshift(() => plain('bubble'), () => plain('bubble'));
  const results = [];
  await Promise.all([1, 2].map(async () => { while (todo.length) results.push(await todo.shift()()); }));
  const stuck = results.filter((r) => !r.ok).length;
  console.log(`quit: ${results.length} times, ${results.filter((r) => r.slow).length} slow, ${stuck} stuck`);
  process.exit(stuck ? 1 : 0);
})().catch((e) => { console.error('quit test failed:', e); process.exit(1); });
