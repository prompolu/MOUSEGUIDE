// Returns a Stripe page for the signed-in user: checkout to start Plus, Pro or Max, or the portal to switch plans or cancel.
import Stripe from 'npm:stripe@23.2.0';
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { json } from '../_shared/http.ts';
import { withCors } from '../_shared/cors.ts';

const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
const stripe = stripeKey ? new Stripe(stripeKey) : null; // null until the Stripe secrets are set
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const landing = `${Deno.env.get('SUPABASE_URL')}/functions/v1/stripe-webhook`;
// STRIPE_PRICE_ID: the Pro price's earlier name.
const PRICES: Record<string, string | undefined> = { plus: Deno.env.get('STRIPE_PRICE_PLUS'), pro: Deno.env.get('STRIPE_PRICE_PRO') ?? Deno.env.get('STRIPE_PRICE_ID'), max: Deno.env.get('STRIPE_PRICE_MAX') };

// withCors: the website opens checkout too.
Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const { action, plan = 'pro' } = await req.json().catch(() => ({}));
  // The app hides the plan buttons until Stripe is set up with every price.
  if (action === 'status') return json({ enabled: !!stripe && Object.values(PRICES).every(Boolean) });
  if (!stripe) return json({ error: 'billing_not_configured' }, 503);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: 'auth' }, 401);

  const { data: profile, error: readError } = await admin.from('profiles').select('plan, stripe_customer_id').eq('id', user.id).maybeSingle();
  // Unread profile looks like Free: a subscriber would get a second checkout instead of the portal.
  if (readError) { console.error('read profile', readError.message); return json({ error: 'server' }, 500); }
  let customer = profile?.stripe_customer_id as string | undefined;

  try {
    // A subscriber who asks to subscribe again gets the portal instead, to switch plans there: never two subscriptions.
    if (action === 'portal' || (action === 'checkout' && profile?.plan !== 'free' && profile?.plan && customer)) {
      if (!customer) return json({ error: 'no_subscription' }, 404);
      const s = await stripe.billingPortal.sessions.create({ customer, return_url: landing });
      return json({ url: s.url });
    }
    if (action === 'checkout') {
      const price = Object.hasOwn(PRICES, plan) ? PRICES[plan] : undefined;
      if (!price) return json({ error: 'bad_plan' }, 400);
      // One Stripe customer per user, made before the first checkout, so every checkout page is for the same customer
      // and Stripe's "limit customers to one subscription" setting can refuse a second one (two tabs, Pro then Max).
      // The idempotency key makes two quick clicks get the same customer.
      if (!customer) {
        customer = (await stripe.customers.create({ email: user.email, metadata: { user_id: user.id } }, { idempotencyKey: `customer-${user.id}` })).id;
        const { error } = await admin.from('profiles').upsert({ id: user.id, stripe_customer_id: customer });
        if (error) throw error;
      }
      const s = await stripe.checkout.sessions.create({
        mode: 'subscription',
        line_items: [{ price, quantity: 1 }],
        client_reference_id: user.id,
        integration_identifier: `mouseguide-app-${plan}-qhxwmzrk`, // tells the checkout flows apart in the Dashboard
        customer,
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
}));
