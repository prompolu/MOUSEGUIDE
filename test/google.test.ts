import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authUrl, decrypt, encrypt, GOOGLE_SCOPES } from '../supabase/functions/_shared/google.ts';

const key = Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString('base64');

test('Google refresh tokens are encrypted, and only the right key opens them', async () => {
  const box = await encrypt('1//refresh-token', key);
  assert.ok(!box.includes('refresh'));
  assert.notEqual(box, await encrypt('1//refresh-token', key)); // fresh IV every time
  assert.equal(await decrypt(box, key), '1//refresh-token');
  await assert.rejects(decrypt(box, Buffer.alloc(32, 7).toString('base64')));
  await assert.rejects(encrypt('x', Buffer.alloc(16).toString('base64')));
});

test('the Google sign-in link asks for calendar events only (no Drive)', () => {
  const u = new URL(authUrl({ clientId: 'id', clientSecret: 's', key, redirectUri: 'https://x.supabase.co/functions/v1/connectors-callback' }, 'abc'));
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.deepEqual(u.searchParams.get('scope')!.split(' '), GOOGLE_SCOPES);
  assert.ok(GOOGLE_SCOPES.includes('https://www.googleapis.com/auth/calendar.events') && !GOOGLE_SCOPES.some((s) => s.includes('/auth/drive')));
  assert.equal(u.searchParams.get('include_granted_scopes'), null); // it would bring back Drive access given earlier
  assert.equal(u.searchParams.get('state'), 'abc');
  assert.equal(u.searchParams.get('client_secret'), null);
});
