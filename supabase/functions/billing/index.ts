// Returns a Stripe page for the signed-in user: checkout to start Pro, or the portal to manage or cancel it.
import Stripe from 'npm:stripe@23.2.0';
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
const stripe = stripeKey ? new Stripe(stripeKey) : null; // null until the Stripe secrets are set
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const landing = `${Deno.env.get('SUPABASE_URL')}/functions/v1/stripe-webhook`;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const { action } = await req.json().catch(() => ({}));
  // The app hides "Upgrade to Pro" until Stripe is set up.
  if (action === 'status') return json({ enabled: !!stripe && !!Deno.env.get('STRIPE_PRICE_ID') });
  if (!stripe) return json({ error: 'billing_not_configured' }, 503);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: 'auth' }, 401);

  const { data: profile } = await admin.from('profiles').select('plan, stripe_customer_id').eq('id', user.id).maybeSingle();
  const customer = profile?.stripe_customer_id as string | undefined;

  try {
    // A Pro user who asks to subscribe again gets the portal instead: never two subscriptions.
    if (action === 'portal' || (action === 'checkout' && profile?.plan === 'pro' && customer)) {
      if (!customer) return json({ error: 'no_subscription' }, 404);
      const s = await stripe.billingPortal.sessions.create({ customer, return_url: landing });
      return json({ url: s.url });
    }
    if (action === 'checkout') {
      const s = await stripe.checkout.sessions.create({
        mode: 'subscription',
        line_items: [{ price: Deno.env.get('STRIPE_PRICE_ID')!, quantity: 1 }],
        client_reference_id: user.id,
        ...(customer ? { customer } : { customer_email: user.email }),
        success_url: `${landing}?status=done`,
        cancel_url: landing,
      });
      return json({ url: s.url });
    }
    return json({ error: 'bad_action' }, 400);
  } catch (e) {
    console.error('stripe', (e as Error).message);
    return json({ error: 'server' }, 502);
  }
});
