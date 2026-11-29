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
});

test('plan comes from the current subscription statuses', () => {
  assert.equal(planFor(['canceled', 'active']), 'pro');
  assert.equal(planFor(['past_due']), 'pro');
  assert.equal(planFor(['canceled', 'incomplete_expired']), 'free');
  assert.equal(planFor([]), 'free');
});
