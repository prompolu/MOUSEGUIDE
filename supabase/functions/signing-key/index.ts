// Gives MouseGuide's macOS signing key to GitHub's own build of this repository, which proves who it is with a
// short-lived GitHub OIDC token (no password stored anywhere). The first build creates the key and stores it here
// once; later builds fetch it. Public function: the GitHub token is the authentication.
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5.9.6';
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { allowedRun, OIDC_AUDIENCE, OIDC_ISSUER, validKey } from './claims.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const jwks = createRemoteJWKSet(new URL(`${OIDC_ISSUER}/.well-known/jwks`));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const secret = async (name: string) => (await admin.rpc('app_secret', { p_name: name })).data as string | null;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  let claims;
  try {
    ({ payload: claims } = await jwtVerify(token, jwks, { issuer: OIDC_ISSUER, audience: OIDC_AUDIENCE, algorithms: ['RS256'], maxTokenAge: '10m' }));
  } catch {
    return json({ error: 'auth' }, 401);
  }
  const refused = allowedRun(claims);
  if (refused) { console.error('signing-key refused', refused, claims.repository, claims.ref, claims.event_name); return json({ error: refused }, 403); }

  const body = await req.json().catch(() => ({}));
  if (body.action === 'get') {
    const [p12, password] = await Promise.all([secret('MAC_SIGNING_P12'), secret('MAC_SIGNING_PASSWORD')]);
    if (!p12 || !password) return json({ error: 'no_key' }, 404);
    console.log('signing key given to', claims.ref, claims.run_id);
    return json({ p12, password });
  }
  if (body.action === 'store') {
    if (!validKey(body)) return json({ error: 'bad_key' }, 400);
    const { data, error } = await admin.rpc('store_signing_key', { p_p12: body.p12, p_password: body.password });
    if (error) { console.error('store_signing_key', error.message); return json({ error: 'server' }, 500); }
    console.log(data ? 'signing key stored by' : 'signing key already existed; kept it, refused new one from', claims.ref, claims.run_id);
    return json({ stored: data === true });
  }
  return json({ error: 'bad_action' }, 400);
});
