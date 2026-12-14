// Maps a Stripe event to the change in a user's plan. No imports, so Node tests can load it.

// deno-lint-ignore no-explicit-any
type Any = any;

export type PlanChange =
  | { by: 'user'; userId: string; customerId: string } // a checkout finished: link the customer, then re-check
  | { by: 'customer'; customerId: string }             // a subscription changed: re-check
  | { by: 'fraud'; chargeId: string };                 // the card issuer warns the charge is fraud: end the subscription

export function planChange(event: Any): PlanChange | null {
  const o = event?.data?.object;
  switch (event?.type) {
    case 'checkout.session.completed':
      if (o?.mode !== 'subscription' || !o.client_reference_id || !o.customer) return null;
      return { by: 'user', userId: String(o.client_reference_id), customerId: String(o.customer) };
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return o?.customer ? { by: 'customer', customerId: String(o.customer) } : null;
    case 'radar.early_fraud_warning.created':
      return o?.charge ? { by: 'fraud', chargeId: String(typeof o.charge === 'string' ? o.charge : o.charge.id) } : null;
    default:
      return null;
  }
}

// The plan follows Stripe's current state, not the event, so late or out-of-order events can't grant a plan. Max
// when a live subscription has Max's price, Plus when all of them have Plus's; any other live subscription is Pro.
const ACTIVE = new Set(['active', 'trialing', 'past_due']); // past_due: Stripe is still retrying the card
export type Sub = { status: string; prices: string[] };
export function planFor(subs: Sub[], maxPrice?: string, plusPrice?: string): 'free' | 'plus' | 'pro' | 'max' {
  const live = subs.filter((s) => ACTIVE.has(s.status));
  if (maxPrice && live.some((s) => s.prices.includes(maxPrice))) return 'max';
  if (!live.length) return 'free';
  return plusPrice && live.every((s) => s.prices.includes(plusPrice)) ? 'plus' : 'pro';
}
