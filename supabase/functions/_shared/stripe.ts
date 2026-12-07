// Ends every subscription of a customer that hasn't ended yet: active, trialing, past_due (Stripe still retrying a
// failed card), unpaid, incomplete or paused. Used for a fraud warning and for account deletion. Returns how many.
// No imports, so Node tests can load it.

// deno-lint-ignore no-explicit-any
type StripeLike = { subscriptions: { list(p: any): Promise<{ data: { id: string; status: string }[] }>; cancel(id: string): Promise<unknown> } };

const ENDED = new Set(['canceled', 'incomplete_expired']);

export async function cancelSubscriptions(stripe: StripeLike, customer: string): Promise<number> {
  const subs = await stripe.subscriptions.list({ customer, status: 'all', limit: 100 });
  const open = subs.data.filter((s) => !ENDED.has(s.status));
  for (const s of open) await stripe.subscriptions.cancel(s.id);
  return open.length;
}
