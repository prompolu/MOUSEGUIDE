// Paddle Billing: its API, the customer's open subscriptions, and the webhook signature. No imports, so Node tests can load it.

// deno-lint-ignore no-explicit-any
type Any = any;
export type Api = (path: string, body?: unknown, method?: 'PATCH') => Promise<Any>;

// PADDLE_ENV=sandbox uses Paddle's test system (test cards, no real money).
export function paddleApi(key: string, sandbox: boolean, fetchFn: typeof fetch = fetch): Api {
  const base = sandbox ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com';
  return async (path, body, method) => {
    const r = await fetchFn(base + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Paddle-Version': '1' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`paddle ${r.status} ${j?.error?.code ?? ''}`), { status: r.status });
    return j;
  };
}

// Every subscription that hasn't ended: active, trialing, past_due (Paddle still retrying the card) or paused.
export type Subscription = { id: string; status: string; items: { price: { id: string } }[] };
const OPEN = new Set(['active', 'trialing', 'past_due', 'paused']);
export async function openSubscriptions(api: Api, customer: string): Promise<Subscription[]> {
  const all: Subscription[] = (await api(`/subscriptions?customer_id=${encodeURIComponent(customer)}&status=active,trialing,past_due,paused&per_page=200`)).data ?? [];
  // Filtered here too: an ended subscription of the same customer (an account deleted and made again) must not count.
  return all.filter((s) => OPEN.has(s.status));
}

// Ends them now, not at the end of the period. Used for account deletion. Returns how many.
export async function cancelSubscriptions(api: Api, customer: string): Promise<number> {
  const open = await openSubscriptions(api, customer);
  for (const s of open) await api(`/subscriptions/${s.id}/cancel`, { effective_from: 'immediately' });
  return open.length;
}

// Moves the one open subscription to another price now. Paddle charges (or credits) the difference for the rest of
// the month to the saved card, and the plan follows from what it returns.
export async function switchPlan(api: Api, sub: Subscription, price: string): Promise<Subscription> {
  if (sub.items.some((i) => i.price.id === price)) return sub;
  return (await api(`/subscriptions/${sub.id}`, { items: [{ price_id: price, quantity: 1 }], proration_billing_mode: 'prorated_immediately' }, 'PATCH')).data;
}

// The user's Paddle customer: made once per email. A second click (or a customer made earlier) gets Paddle's 409,
// and then the one that has the email. Emails are confirmed at sign-up, so it is this user's.
export async function customerFor(api: Api, email: string, userId: string): Promise<string> {
  try {
    return (await api('/customers', { email, custom_data: { user_id: userId } })).data.id;
  } catch (e) {
    if ((e as { status?: number }).status !== 409) throw e;
    const found = (await api(`/customers?email=${encodeURIComponent(email)}`)).data?.[0]?.id;
    if (!found) throw e;
    return found;
  }
}

// Paddle-Signature: "ts=<unix seconds>;h1=<hex HMAC-SHA256 of `ts:body`>", h1 repeated while a secret is rotated.
// Older than 5 minutes is refused, so a captured request can't be replayed later.
export async function verifySignature(body: string, header: string, secret: string, now = Date.now() / 1000): Promise<boolean> {
  const parts = header.split(';').map((p) => p.split('='));
  const ts = parts.find(([k]) => k === 'ts')?.[1];
  const sigs = parts.filter(([k, v]) => k === 'h1' && /^[0-9a-f]{64}$/.test(v ?? '')).map(([, v]) => v);
  if (!secret || !ts || !/^\d{1,12}$/.test(ts) || Math.abs(now - Number(ts)) > 300 || !sigs.length) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const h of sigs) {
    const bytes = new Uint8Array(h.match(/../g)!.map((b) => parseInt(b, 16)));
    if (await crypto.subtle.verify('HMAC', key, bytes, enc.encode(`${ts}:${body}`))) return true; // constant-time compare
  }
  return false;
}
