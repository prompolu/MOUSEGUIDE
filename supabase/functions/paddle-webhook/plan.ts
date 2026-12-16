// Which customer a Paddle event is about, and the plan their subscriptions give. No imports, so Node tests can load it.

// deno-lint-ignore no-explicit-any
type Any = any;

// Any subscription event (created, updated, activated, canceled, past_due, paused, resumed...) means: re-check the customer.
export function customerOf(event: Any): string | null {
  if (typeof event?.event_type !== 'string' || !event.event_type.startsWith('subscription.')) return null;
  const c = event?.data?.customer_id;
  return typeof c === 'string' && /^ctm_\w+$/.test(c) ? c : null;
}

// The plan follows Paddle's current state, not the event, so late or out-of-order events can't grant a plan. Max
// when a live subscription has Max's price, Plus when all of them have Plus's; any other live subscription is Pro.
const ACTIVE = new Set(['active', 'trialing', 'past_due']); // past_due: Paddle is still retrying the card
export type Sub = { status: string; prices: string[] };
export function planFor(subs: Sub[], maxPrice?: string, plusPrice?: string): 'free' | 'plus' | 'pro' | 'max' {
  const live = subs.filter((s) => ACTIVE.has(s.status));
  if (maxPrice && live.some((s) => s.prices.includes(maxPrice))) return 'max';
  if (!live.length) return 'free';
  return plusPrice && live.every((s) => s.prices.includes(plusPrice)) ? 'plus' : 'pro';
}
