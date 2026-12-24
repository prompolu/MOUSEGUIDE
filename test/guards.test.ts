import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const fn = (name: string) => readFileSync(new URL(`../supabase/functions/${name}/index.ts`, import.meta.url), 'utf8');

// esbuild (server.ts) keeps one of two imports of the same name and says nothing; the real server would not start.
test("the server functions' main files: no name used twice, none missing", () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const files = readdirSync(`${root}supabase/functions`).map((n) => `supabase/functions/${n}/index.ts`).filter((f) => existsSync(root + f));
  const { stdout } = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', '--target', 'es2024', '--lib', 'es2024,dom,dom.iterable', '--module', 'esnext',
    '--moduleResolution', 'bundler', '--allowImportingTsExtensions', '--skipLibCheck', ...files], { cwd: root, encoding: 'utf8' });
  assert.match(stdout, /Cannot find name 'Deno'/); // it ran, and Deno's own names are the only unknown ones
  assert.deepEqual(stdout.split('\n').filter((l) => /error TS(2300|2304|2305|2339|2451|2552|2554)\b/.test(l) && !l.includes("'Deno'")), []);
});

// A failed profile read looked like "no subscription": deleting the account then left the card being charged,
// and billing offered a subscriber a second checkout instead of the portal.
test('account deletion stops if the profile (and so the subscription) could not be read', () => {
  const src = fn('account');
  const guard = src.indexOf("if (readError) {"), del = src.indexOf('deleteUser(');
  assert.ok(guard > 0 && guard < del && /return json\(\{ error: 'server' \}, 500\)/.test(src.slice(guard, del)));
});
test('billing stops if the profile could not be read', () => {
  const src = fn('billing');
  const guard = src.indexOf("if (readError) {"), checkout = src.indexOf("api('/transactions'");
  assert.ok(guard > 0 && guard < checkout);
});

// "Save as PDF" did nothing in the desktop app: the button's channel was missing from the preload's list, and the
// website, where the tests pressed it, has no such list.
test('every channel the app\'s pages use is let through by the preload', () => {
  const preload = readFileSync(new URL('../src/preload.ts', import.meta.url), 'utf8');
  const ui = new URL('../ui/', import.meta.url);
  const pages = readdirSync(ui).filter((f) => f.endsWith('.jsx')).map((f) => readFileSync(new URL(f, ui), 'utf8')).join('\n');
  for (const [kind, list] of [['invoke', 'INVOKE'], ['send', 'SEND'], ['on', 'RECEIVE']]) {
    const allowed = preload.match(new RegExp(`const ${list} = new Set\\(\\[([\\s\\S]*?)\\]\\)`))![1];
    const used = [...pages.matchAll(new RegExp(`mg\\.${kind}\\('([^']+)'`, 'g'))].map((m) => m[1]);
    assert.ok(used.length > 3);
    assert.deepEqual(used.filter((c) => !allowed.includes(`'${c}'`)), [], `mg.${kind}`);
  }
});
