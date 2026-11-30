// Receives crash and error reports from the desktop app (signed-in users only, 50 a day each).
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token);
  if (!auth?.user) return json({ error: 'auth' }, 401);
  if (Number(req.headers.get('content-length') ?? 0) > 8_000) return json({ error: 'too_large' }, 413);
  const r = await req.json().catch(() => null);
  if (!r || typeof r !== 'object') return json({ error: 'bad_body' }, 400);
  const { error } = await admin.rpc('report_error', {
    p_user: auth.user.id, p_version: str(r.version, 20), p_os: str(r.os, 40), p_kind: str(r.kind, 40),
    p_message: str(r.message, 500), p_stack: str(r.stack, 2000),
  });
  if (error) { console.error('report_error', error.message); return json({ error: 'server' }, 500); }
  return json({ ok: true });
});
