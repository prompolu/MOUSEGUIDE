// Google sends the user back here after they allowed (or refused) MouseGuide. Public by necessity (Google can't
// send a MouseGuide sign-in), so it trusts nothing but the one-time state it created for that account, 10 minutes
// at most. It stores the encrypted refresh token and sends the browser to a "you can go back" page.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { encrypt, GOOGLE_SCOPES } from '../_shared/google.ts';
import { secret } from '../_shared/http.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const [ID, SECRET, KEY] = await Promise.all(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'CONNECTOR_KEY'].map((n) => secret(admin, n)));
const DONE = 'https://lemai-app.pages.dev/connected.html';
const back = (result: string) => new Response(null, { status: 302, headers: { Location: `${DONE}?result=${result}`, 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method !== 'GET') return new Response(null, { status: 405 });
  const q = new URL(req.url).searchParams;
  const state = q.get('state') ?? '';
  if (!/^[a-f0-9]{64}$/.test(state) || !ID || !SECRET || !KEY) return back('error');
  const { data: row } = await admin.from('oauth_states').delete().eq('state', state).select('user_id, created_at').maybeSingle(); // single use
  if (!row || Date.now() - Date.parse(row.created_at) > 10 * 60_000) return back('expired');
  const code = q.get('code');
  if (q.get('error') || !code) return back('cancelled');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: ID, client_secret: SECRET, redirect_uri: `${Deno.env.get('SUPABASE_URL')}/functions/v1/connectors-callback` }),
  });
  const t = await res.json().catch(() => ({}));
  if (!res.ok || !t.refresh_token) { console.error('google exchange', res.status, t.error); return back('error'); }
  const granted = String(t.scope ?? '').split(' ');
  if (!GOOGLE_SCOPES.slice(2).every((s) => granted.includes(s))) return back('scopes'); // calendar access needed

  // The email in Google's id_token (received directly from Google over TLS). It must be the MouseGuide account's own
  // email: otherwise someone could start "Connect Google" in their account, send the link to another person, and get
  // that person's calendar in their account once they approve.
  let email: string | null = null;
  // Only an address Google itself verified counts.
  try { const c = JSON.parse(atob(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); email = c.email_verified === true ? c.email ?? null : null; } catch { /* checked below */ }
  const { data: owner } = await admin.auth.admin.getUserById(row.user_id);
  if (!email || !owner?.user?.email || email.toLowerCase() !== owner.user.email.toLowerCase()) return back('mismatch');
  const { error } = await admin.from('connector_tokens').upsert({ user_id: row.user_id, provider: 'google', refresh: await encrypt(t.refresh_token, KEY), email, connected_at: new Date().toISOString() });
  if (error) { console.error('connector_tokens', error.message); return back('error'); }
  return back('connected');
});
