// Deletes the signed-in user's account: cancels any Paddle subscription first, then removes the user.
// Their plan, profile, usage and counts go with them (foreign keys cascade); their photos are removed first.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { withCors } from '../_shared/cors.ts';
import { cancelSubscriptions, paddleApi } from '../_shared/paddle.ts';
import { json } from '../_shared/http.ts';
import { wipePhotos } from '../_shared/photos.ts';

const key = Deno.env.get('PADDLE_API_KEY')?.trim();
const api = key ? paddleApi(key, Deno.env.get('PADDLE_ENV')?.trim() === 'sandbox') : null;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: 'auth' }, 401);
  const { action } = await req.json().catch(() => ({}));
  if (action !== 'delete') return json({ error: 'bad_action' }, 400);

  const { data: profile, error: readError } = await admin.from('profiles').select('paddle_customer_id').eq('id', user.id).maybeSingle();
  // Unread profile = unknown subscription: deleting now could leave the card being charged with no account.
  if (readError) { console.error('read profile', readError.message); return json({ error: 'server' }, 500); }
  const customer = profile?.paddle_customer_id as string | undefined;
  if (customer) {
    if (!api) return json({ error: 'billing_not_configured' }, 503); // never leave a paid subscription running
    try {
      await cancelSubscriptions(api, customer);
    } catch (e) {
      console.error('cancel subscription', (e as Error).message);
      return json({ error: 'server' }, 502);
    }
  }

  // The profile photo and the photos of their site are files, not rows, so nothing cascades to them. Removing a missing file is fine.
  await admin.storage.from('avatars').remove([`${user.id}/avatar.jpg`]).catch(() => {});
  try { // public photos must not outlive the account: when they can't be removed, nothing is, and the person can try again
    const { data: site, error } = await admin.from('sites').select('slug').eq('user_id', user.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (site) await wipePhotos(admin, site.slug);
  } catch (e) { console.error('delete site photos', (e as Error).message); return json({ error: 'server' }, 500); }
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) { console.error('delete user', error.message); return json({ error: 'server' }, 500); }
  return json({ ok: true });
}));
