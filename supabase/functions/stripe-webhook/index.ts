// Stripe calls this when a subscription starts, changes or ends; it switches the user's plan.
// Deployed with verify_jwt = false: Stripe's signature is the authentication.
// A GET shows the page users land on after paying.
import Stripe from 'npm:stripe@23.2.0';
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { planChange, planFor } from './plan.ts';

const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
const stripe = stripeKey ? new Stripe(stripeKey) : null; // null until the Stripe secrets are set
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  if (req.method === 'GET') {
    const ok = new URL(req.url).searchParams.get('status') === 'done';
    return new Response(
      ok ? 'Thank you! MouseGuide Pro is active. You can close this tab.\nMerci ! MouseGuide Pro est actif. Vous pouvez fermer cet onglet.'
        : 'You can close this tab and go back to MouseGuide.\nVous pouvez fermer cet onglet et revenir à MouseGuide.',
      { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
    );
  }

  if (!stripe) return new Response('billing not configured', { status: 503 });
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      await req.text(), req.headers.get('Stripe-Signature') ?? '', Deno.env.get('STRIPE_WEBHOOK_SECRET')!,
      undefined, Stripe.createSubtleCryptoProvider(),
    );
  } catch (e) {
    console.error('bad stripe signature', (e as Error).message);
    return new Response('bad signature', { status: 400 });
  }

  const change = planChange(event);
  if (!change) return new Response('ignored');
  try {
    const subs = await stripe.subscriptions.list({ customer: change.customerId, status: 'all', limit: 20 });
    const plan = planFor(subs.data.map((s) => ({ status: s.status, prices: s.items.data.map((i) => i.price.id) })), Deno.env.get('STRIPE_PRICE_MAX'));
    const { error } = change.by === 'user'
      ? await admin.from('profiles').upsert({ id: change.userId, plan, stripe_customer_id: change.customerId })
      : await admin.from('profiles').update({ plan }).eq('stripe_customer_id', change.customerId);
    if (error) throw error;
  } catch (e) {
    console.error('plan update failed', e);
    return new Response('retry later', { status: 500 }); // Stripe retries
  }
  return new Response('ok');
});
