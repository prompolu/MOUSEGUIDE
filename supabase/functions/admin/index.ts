// The owner dashboard's data. Only accounts listed in public.admins get anything, and only after a second step:
// Face ID / Touch ID / Windows Hello (a Supabase passkey, which raises the session to "aal2") or the 6-digit PIN.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { withCors } from '../_shared/cors.ts';
import { json } from '../_shared/http.ts';
import { wipePhotos } from '../_shared/photos.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

// Is the AI key still accepted by Google? Listing models is free and uses no quota.
async function aiHealth(): Promise<'ok' | 'key_rejected' | 'unreachable' | 'no_key'> {
  const key = Deno.env.get('GEMINI_API_KEY') ?? (await admin.rpc('app_secret', { p_name: 'GEMINI_API_KEY' })).data;
  if (!key) return 'no_key';
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(8000) });
    return res.ok ? 'ok' : [400, 401, 403].includes(res.status) ? 'key_rejected' : 'unreachable';
  } catch { return 'unreachable'; }
}

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: claims } = await admin.auth.getClaims(token); // verifies the signature
  const user = claims?.claims?.sub;
  if (!user || !(await admin.auth.getUser(token)).data.user) return json({ error: 'auth' }, 401); // and that the session is live
  const { data: row } = await admin.from('admins').select('pin_hash').eq('user_id', user).maybeSingle();
  if (!row) return json({ error: 'not_admin' }, 403);

  const body = await req.json().catch(() => ({}));
  const faceId = claims.claims.aal === 'aal2';
  if (body?.action === 'status') return json({ has_pin: !!row.pin_hash, unlocked: faceId });

  let unlocked = faceId;
  if (!unlocked && typeof body?.pin === 'string') {
    const { data: r, error } = await admin.rpc('admin_check_pin', { p_user: user, p_pin: body.pin.slice(0, 12) });
    if (error) { console.error('admin_check_pin', error.message); return json({ error: 'server' }, 500); }
    if (r === 'locked') return json({ error: 'locked' }, 429);
    if (r !== 'ok') return json({ error: r === 'no_pin' ? 'no_pin' : 'wrong_pin' }, 401);
    unlocked = true;
  }

  if (body?.action === 'set_pin') {
    // The first PIN needs only the password (there's nothing to protect yet); changing it needs the second step.
    if (row.pin_hash && !unlocked) return json({ error: 'second_step' }, 401);
    const { data: ok } = await admin.rpc('admin_set_pin', { p_user: user, p_pin: String(body.new_pin ?? '') });
    return ok ? json({ ok: true }) : json({ error: 'bad_pin' }, 400);
  }
  if (!unlocked) return json({ error: 'second_step' }, 401);

  if (body?.action === 'stats') {
    const days = [7, 30, 90].includes(body.days) ? body.days : 30;
    const [{ data: stats, error }, ai] = await Promise.all([admin.rpc('admin_stats', { p_days: days }), aiHealth()]);
    if (error) { console.error('admin_stats', error.message); return json({ error: 'server' }, 500); }
    return json({ ...stats, health: { server: 'ok', ai, checked_at: new Date().toISOString() } });
  }
  // The free sites: the list to look through, and one decision.
  if (body?.action === 'sites' || (body?.action === 'site' && ['live', 'hidden'].includes(body.state))) {
    const { data, error } = body.action === 'sites' ? await admin.rpc('site_list') : await admin.rpc('site_review', { p_slug: String(body.slug ?? ''), p_state: body.state, p_seen: body.seen ?? null });
    if (error) { console.error(body.action, error.message); return json({ error: 'server' }, 500); }
    if (body.state === 'hidden' && data) try { await wipePhotos(admin, String(body.slug)); } catch (e) { console.error((e as Error).message); return json({ error: 'server' }, 500); } // hidden, but Hide must be pressed again
    return json(body.action === 'sites' ? data : { ok: data });
  }
  return json({ error: 'bad_action' }, 400);
}));
