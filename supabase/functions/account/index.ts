// Deletes the signed-in user's account: cancels any Stripe subscription first, then removes the user.
// Their plan, profile, usage and counts go with them (foreign keys cascade); the profile photo is removed first.
import Stripe from 'npm:stripe@23.2.0';
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { withCors } from '../_shared/cors.ts';

const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
const stripe = stripeKey ? new Stripe(stripeKey) : null;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: 'auth' }, 401);
  const { action } = await req.json().catch(() => ({}));
  if (action !== 'delete') return json({ error: 'bad_action' }, 400);

  const { data: profile } = await admin.from('profiles').select('stripe_customer_id').eq('id', user.id).maybeSingle();
  const customer = profile?.stripe_customer_id as string | undefined;
  if (customer) {
    if (!stripe) return json({ error: 'billing_not_configured' }, 503); // never leave a paid subscription running
    try {
      const subs = await stripe.subscriptions.list({ customer, status: 'all', limit: 20 });
      for (const s of subs.data) if (!['canceled', 'incomplete_expired'].includes(s.status)) await stripe.subscriptions.cancel(s.id);
    } catch (e) {
      console.error('cancel subscription', (e as Error).message);
      return json({ error: 'server' }, 502);
    }
  }

  // The profile photo is a file, not a row, so nothing cascades to it. Removing a missing file is fine.
  await admin.storage.from('avatars').remove([`${user.id}/avatar.jpg`]).catch(() => {});
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) { console.error('delete user', error.message); return json({ error: 'server' }, 500); }
  return json({ ok: true });
}));
