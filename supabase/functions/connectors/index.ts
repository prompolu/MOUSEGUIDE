// The signed-in user's Google connector: status, start (the Google sign-in link), disconnect, and creating a
// calendar event the user just confirmed in the app. Google tokens never leave the server.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { withCors } from '../_shared/cors.ts';
import { accessToken, authUrl, createEvent, decrypt, GoogleConfig } from '../_shared/google.ts';
import { checkEvent } from '../guide/chat.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const secret = async (name: string) => Deno.env.get(name) ?? (await admin.rpc('app_secret', { p_name: name })).data ?? undefined;

const [ID, SECRET, KEY] = await Promise.all(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'CONNECTOR_KEY'].map(secret));
const GOOGLE: GoogleConfig | null = ID && SECRET && KEY
  ? { clientId: ID, clientSecret: SECRET, key: KEY, redirectUri: `${Deno.env.get('SUPABASE_URL')}/functions/v1/connectors-callback` } : null;

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const user = (await admin.auth.getUser(token)).data.user;
  if (!user) return json({ error: 'auth' }, 401);
  const body = await req.json().catch(() => ({}));
  const row = (await admin.from('connector_tokens').select('refresh, email').eq('user_id', user.id).eq('provider', 'google').maybeSingle()).data;

  if (body?.action === 'status') return json({ google: { available: !!GOOGLE, connected: !!row, email: row?.email ?? null } });
  if (!GOOGLE) return json({ error: 'not_configured' }, 503);

  if (body?.action === 'start') {
    const state = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
    await admin.from('oauth_states').delete().eq('user_id', user.id);
    const { error } = await admin.from('oauth_states').insert({ state, user_id: user.id, provider: 'google' });
    if (error) { console.error('oauth_states', error.message); return json({ error: 'server' }, 500); }
    return json({ url: authUrl(GOOGLE, state, user.email) });
  }

  if (body?.action === 'disconnect') {
    if (row) {
      // Also tell Google, so the access is gone there too (best effort).
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(await decrypt(row.refresh, GOOGLE.key))}`, { method: 'POST' }).catch(() => {});
      await admin.from('connector_tokens').delete().eq('user_id', user.id).eq('provider', 'google');
    }
    return json({ ok: true });
  }

  if (body?.action === 'create_event') {
    if (!row) return json({ error: 'not_connected' }, 409);
    const event = checkEvent(body.event); // checked again: the app only relays what the user confirmed
    if (!event) return json({ error: 'bad_event' }, 400);
    try {
      const link = await createEvent(event, await accessToken(await decrypt(row.refresh, GOOGLE.key), GOOGLE));
      return json({ ok: true, link: link ?? null });
    } catch (e) {
      const code = (e as Error).message === 'google_revoked' ? 'not_connected' : 'google';
      if (code === 'not_connected') await admin.from('connector_tokens').delete().eq('user_id', user.id).eq('provider', 'google');
      console.error('create_event', (e as Error).message);
      return json({ error: code }, 502);
    }
  }
  return json({ error: 'bad_action' }, 400);
}));
