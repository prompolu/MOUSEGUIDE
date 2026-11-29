// Maps a Stripe event to the change in a user's plan. No imports, so Node tests can load it.

// deno-lint-ignore no-explicit-any
type Any = any;

export type PlanChange =
  | { by: 'user'; userId: string; customerId: string } // a checkout finished: link the customer, then re-check
  | { by: 'customer'; customerId: string };            // a subscription changed: re-check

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
    default:
      return null;
  }
}

// The plan follows Stripe's current state, not the event, so late or out-of-order events can't grant Pro.
const ACTIVE = new Set(['active', 'trialing', 'past_due']); // past_due: Stripe is still retrying the card
export const planFor = (statuses: string[]): 'free' | 'pro' => (statuses.some((s) => ACTIVE.has(s)) ? 'pro' : 'free');
