// Returns a Paddle page for the signed-in user: checkout to start Plus, Pro or Max, or the portal to switch plans or cancel.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { json } from '../_shared/http.ts';
import { withCors } from '../_shared/cors.ts';
import { customerFor, openSubscriptions, paddleApi, switchPlan } from '../_shared/paddle.ts';
import { planFor } from '../paddle-webhook/plan.ts';

const key = Deno.env.get('PADDLE_API_KEY')?.trim();
const sandbox = Deno.env.get('PADDLE_ENV')?.trim() === 'sandbox';
const clientToken = Deno.env.get('PADDLE_CLIENT_TOKEN')?.trim(); // public by design: it only opens Paddle's checkout
const api = key ? paddleApi(key, sandbox) : null; // null until the Paddle secrets are set
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const PRICES: Record<string, string | undefined> = { plus: Deno.env.get('PADDLE_PRICE_PLUS')?.trim(), pro: Deno.env.get('PADDLE_PRICE_PRO')?.trim(), max: Deno.env.get('PADDLE_PRICE_MAX')?.trim() };
// Paddle opens checkout on this page of the website (its domain must be approved in Paddle). Paddle adds ?_ptxn=.
const PAY_PAGE = 'https://prompolu.github.io/MOUSEGUIDE/pay.html';

// withCors: the website opens checkout too.
Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const { action, plan = 'pro' } = await req.json().catch(() => ({}));
  // The app hides the plan buttons until Paddle is set up with every price.
  if (action === 'status') return json({ enabled: !!api && !!clientToken && Object.values(PRICES).every(Boolean) });
  if (!api || !clientToken) return json({ error: 'billing_not_configured' }, 503);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user?.email) return json({ error: 'auth' }, 401);

  const { data: profile, error: readError } = await admin.from('profiles').select('plan, paddle_customer_id').eq('id', user.id).maybeSingle();
  // Unread profile looks like Free: a subscriber would get a second checkout instead of the portal.
  if (readError) { console.error('read profile', readError.message); return json({ error: 'server' }, 500); }
  let customer = profile?.paddle_customer_id as string | undefined;

  try {
    // A subscriber who asks to subscribe again gets the portal instead, to switch plans there: never two subscriptions.
    const subs = customer ? await openSubscriptions(api, customer) : [];
    if (action === 'portal' || (action === 'checkout' && subs.length)) {
      if (!customer) return json({ error: 'no_subscription' }, 404);
      const s = await api(`/customers/${customer}/portal-sessions`, subs.length ? { subscription_ids: subs.slice(0, 25).map((x) => x.id) } : {});
      return json({ url: s.data.urls.general.overview });
    }
    // A subscriber picks another plan in Lemai: the subscription changes in place, never a second one.
    if (action === 'switch') {
      const price = Object.hasOwn(PRICES, plan) ? PRICES[plan] : undefined;
      if (!price) return json({ error: 'bad_plan' }, 400);
      if (subs.length !== 1) {
        console.error('switch: open subscriptions', subs.length, subs.map((x) => x.status).join(','));
        return json({ error: 'no_subscription' }, 409);
      }
      const s = await switchPlan(api, subs[0], price);
      const now = planFor([{ status: s.status, prices: s.items.map((i) => i.price.id) }], PRICES.max, PRICES.plus);
      // Written now so the app shows it at once; the webhook writes the same plan when Paddle calls.
      const { error } = await admin.from('profiles').update({ plan: now }).eq('id', user.id);
      if (error) throw error;
      return json({ ok: true, plan: now });
    }
    if (action === 'checkout') {
      const price = Object.hasOwn(PRICES, plan) ? PRICES[plan] : undefined;
      if (!price) return json({ error: 'bad_plan' }, 400);
      // Saved before checkout, so the webhook finds the user by customer the moment the subscription starts.
      if (!customer) {
        customer = await customerFor(api, user.email, user.id);
        const { error } = await admin.from('profiles').upsert({ id: user.id, paddle_customer_id: customer });
        if (error) throw error;
      }
      const t = await api('/transactions', {
        items: [{ price_id: price, quantity: 1 }],
        customer_id: customer,
        custom_data: { user_id: user.id },
        checkout: { url: PAY_PAGE },
      });
      const url = t.data?.checkout?.url;
      if (typeof url !== 'string' || !url.startsWith(`${PAY_PAGE}?`)) throw new Error('unexpected checkout url');
      // The fragment never leaves the browser: the page reads the token and which Paddle system to use.
      return json({ url: `${url}#${new URLSearchParams({ token: clientToken, env: sandbox ? 'sandbox' : 'production' })}` });
    }
    return json({ error: 'bad_action' }, 400);
  } catch (e) {
    // Says which kind of key is saved (its public prefix only), so a wrong paste is easy to spot.
    const kind = /^(pdl_(sdbx|live)_apikey_|test_|live_|pdl_ntfset_)/.exec(key ?? '')?.[0] ?? `other(len ${key?.length})`;
    console.error('paddle', (e as Error).message, 'key kind:', kind, 'env:', sandbox ? 'sandbox' : 'production');
    return json({ error: 'server' }, 502);
  }
}));
