import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const fn = (name: string) => readFileSync(new URL(`../supabase/functions/${name}/index.ts`, import.meta.url), 'utf8');

// A failed profile read looked like "no subscription": deleting the account then left the card being charged,
// and billing offered a subscriber a second checkout instead of the portal.
test('account deletion stops if the profile (and so the subscription) could not be read', () => {
  const src = fn('account');
  const guard = src.indexOf("if (readError) {"), del = src.indexOf('deleteUser(');
  assert.ok(guard > 0 && guard < del && /return json\(\{ error: 'server' \}, 500\)/.test(src.slice(guard, del)));
});
test('billing stops if the profile could not be read', () => {
  const src = fn('billing');
  const guard = src.indexOf("if (readError) {"), checkout = src.indexOf('checkout.sessions.create');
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
