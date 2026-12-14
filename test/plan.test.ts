import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planChange, planFor } from '../supabase/functions/stripe-webhook/plan.ts';

const ev = (type: string, object: object) => ({ type, data: { object } });

test('checkout links the customer to the user who started it', () => {
  assert.deepEqual(
    planChange(ev('checkout.session.completed', { mode: 'subscription', client_reference_id: 'u1', customer: 'cus_1' })),
    { by: 'user', userId: 'u1', customerId: 'cus_1' },
  );
  assert.equal(planChange(ev('checkout.session.completed', { mode: 'payment', client_reference_id: 'u1', customer: 'cus_1' })), null);
  assert.equal(planChange(ev('checkout.session.completed', { mode: 'subscription', customer: 'cus_1' })), null);
});

test('subscription events trigger a re-check; others are ignored', () => {
  assert.deepEqual(planChange(ev('customer.subscription.deleted', { customer: 'cus_1' })), { by: 'customer', customerId: 'cus_1' });
  assert.equal(planChange(ev('invoice.paid', { customer: 'cus_1' })), null);
  assert.deepEqual(planChange(ev('radar.early_fraud_warning.created', { charge: 'ch_1' })), { by: 'fraud', chargeId: 'ch_1' });
  assert.equal(planChange(ev('radar.early_fraud_warning.created', {})), null);
});

test('plan comes from the current subscription statuses', () => {
  const sub = (status: string, price = 'price_pro') => ({ status, prices: [price] });
  assert.equal(planFor([sub('canceled'), sub('active')], 'price_max'), 'pro');
  assert.equal(planFor([sub('past_due')], 'price_max'), 'pro');
  assert.equal(planFor([sub('canceled'), sub('incomplete_expired')], 'price_max'), 'free');
  assert.equal(planFor([], 'price_max'), 'free');
  assert.equal(planFor([sub('active', 'price_max')], 'price_max'), 'max');
  assert.equal(planFor([sub('canceled', 'price_max'), sub('active')], 'price_max'), 'pro'); // moved down from Max
  assert.equal(planFor([sub('active', 'price_max')]), 'pro'); // Max not set up: no Max
  assert.equal(planFor([sub('active', 'price_plus')], 'price_max', 'price_plus'), 'plus');
  assert.equal(planFor([sub('canceled'), sub('past_due', 'price_plus')], 'price_max', 'price_plus'), 'plus'); // moved down from Pro
  assert.equal(planFor([sub('active', 'price_plus'), sub('active')], 'price_max', 'price_plus'), 'pro'); // the bigger one counts
  assert.equal(planFor([sub('canceled', 'price_plus')], 'price_max', 'price_plus'), 'free');
});

test('a fraud warning or account deletion ends every subscription that has not ended, past_due included', async () => {
  const { cancelSubscriptions } = await import('../supabase/functions/_shared/stripe.ts');
  const cancelled: string[] = [];
  const subs = [['s1', 'active'], ['s2', 'past_due'], ['s3', 'trialing'], ['s4', 'unpaid'], ['s5', 'canceled'], ['s6', 'incomplete_expired']].map(([id, status]) => ({ id, status }));
  const stripe = { subscriptions: {
    list: async (p: { customer: string; status: string }) => { assert.deepEqual([p.customer, p.status], ['cus_1', 'all']); return { data: subs }; },
    cancel: async (id: string) => { cancelled.push(id); },
  } };
  assert.equal(await cancelSubscriptions(stripe, 'cus_1'), 4);
  assert.deepEqual(cancelled, ['s1', 's2', 's3', 's4']);
});
