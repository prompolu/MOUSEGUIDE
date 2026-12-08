import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
