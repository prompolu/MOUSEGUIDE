import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { customerOf, planFor } from '../supabase/functions/paddle-webhook/plan.ts';
import { cancelSubscriptions, customerFor, openSubscriptions, paddleApi, switchPlan, verifySignature } from '../supabase/functions/_shared/paddle.ts';

test('any subscription event re-checks its customer; others are ignored', () => {
  assert.equal(customerOf({ event_type: 'subscription.updated', data: { customer_id: 'ctm_1' } }), 'ctm_1');
  assert.equal(customerOf({ event_type: 'subscription.canceled', data: { customer_id: 'ctm_1' } }), 'ctm_1');
  assert.equal(customerOf({ event_type: 'transaction.completed', data: { customer_id: 'ctm_1' } }), null);
  assert.equal(customerOf({ event_type: 'subscription.updated', data: {} }), null);
  assert.equal(customerOf({ event_type: 'subscription.updated', data: { customer_id: 'ctm_1&status=active' } }), null);
  assert.equal(customerOf(null), null);
});

test('plan comes from the current subscription statuses', () => {
  const sub = (status: string, price = 'pri_pro') => ({ status, prices: [price] });
  assert.equal(planFor([sub('canceled'), sub('active')], 'pri_max'), 'pro');
  assert.equal(planFor([sub('past_due')], 'pri_max'), 'pro');
  assert.equal(planFor([sub('canceled'), sub('paused')], 'pri_max'), 'free');
  assert.equal(planFor([], 'pri_max'), 'free');
  assert.equal(planFor([sub('active', 'pri_max')], 'pri_max'), 'max');
  assert.equal(planFor([sub('canceled', 'pri_max'), sub('active')], 'pri_max'), 'pro'); // moved down from Max
  assert.equal(planFor([sub('active', 'pri_max')]), 'pro'); // Max not set up: no Max
  assert.equal(planFor([sub('active', 'pri_plus')], 'pri_max', 'pri_plus'), 'plus');
  assert.equal(planFor([sub('canceled'), sub('past_due', 'pri_plus')], 'pri_max', 'pri_plus'), 'plus'); // moved down from Pro
  assert.equal(planFor([sub('active', 'pri_plus'), sub('active')], 'pri_max', 'pri_plus'), 'pro'); // the bigger one counts
  assert.equal(planFor([sub('canceled', 'pri_plus')], 'pri_max', 'pri_plus'), 'free');
});

const sign = (body: string, ts: number, secret = 'pdl_ntfset_secret') => `ts=${ts};h1=${createHmac('sha256', secret).update(`${ts}:${body}`).digest('hex')}`;

test('the webhook signature must match the body, the secret and a recent time', async () => {
  const body = '{"event_type":"subscription.updated"}', now = 1_800_000_000;
  assert.equal(await verifySignature(body, sign(body, now), 'pdl_ntfset_secret', now), true);
  assert.equal(await verifySignature(body, `ts=${now};h1=${'0'.repeat(64)};${sign(body, now).split(';')[1]}`, 'pdl_ntfset_secret', now), true); // secret being rotated
  assert.equal(await verifySignature(body + ' ', sign(body, now), 'pdl_ntfset_secret', now), false);
  assert.equal(await verifySignature(body, sign(body, now, 'other'), 'pdl_ntfset_secret', now), false);
  assert.equal(await verifySignature(body, sign(body, now - 301), 'pdl_ntfset_secret', now), false); // replayed later
  assert.equal(await verifySignature(body, sign(body, now), '', now), false);
  for (const h of ['', 'ts=1', `h1=${'a'.repeat(64)}`, 'garbage', `ts=x;h1=${'a'.repeat(64)}`]) assert.equal(await verifySignature(body, h, 'pdl_ntfset_secret', now), false);
});

// A stand-in for Paddle's API: records each call, answers from a table.
function fake(answers: Record<string, (body: any) => { status?: number; json: unknown }>) {
  const calls: [string, string, unknown][] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    const path = url.replace('https://sandbox-api.paddle.com', '');
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push([init.method!, path, body]);
    assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer k');
    const key = Object.keys(answers).find((k) => `${init.method} ${path}`.startsWith(k));
    const a = key ? answers[key](body) : { status: 404, json: { error: { code: 'not_found' } } };
    return new Response(JSON.stringify(a.json), { status: a.status ?? 200 });
  }) as typeof fetch;
  return { api: paddleApi('k', true, fetchFn), calls };
}

test('account deletion ends every open subscription now, past_due and paused included', async () => {
  const { api, calls } = fake({
    'GET /subscriptions?customer_id=ctm_1&status=active,trialing,past_due,paused': () => ({ json: { data: [{ id: 'sub_1', status: 'active' }, { id: 'sub_2', status: 'past_due' }, { id: 'sub_3', status: 'paused' }] } }),
    'POST /subscriptions/': () => ({ json: { data: { status: 'canceled' } } }),
  });
  assert.equal(await cancelSubscriptions(api, 'ctm_1'), 3);
  assert.deepEqual(calls.slice(1), ['sub_1', 'sub_2', 'sub_3'].map((id) => ['POST', `/subscriptions/${id}/cancel`, { effective_from: 'immediately' }]));
});

test('one Paddle customer per email: a second checkout finds the first', async () => {
  const made = fake({ 'POST /customers': (b) => ({ json: { data: { id: 'ctm_new', email: b.email } } }) });
  assert.equal(await customerFor(made.api, 'a@b.co', 'u1'), 'ctm_new');
  assert.deepEqual(made.calls[0], ['POST', '/customers', { email: 'a@b.co', custom_data: { user_id: 'u1' } }]);
  const again = fake({
    'POST /customers': () => ({ status: 409, json: { error: { code: 'customer_already_exists' } } }),
    'GET /customers?email=a%40b.co': () => ({ json: { data: [{ id: 'ctm_old' }] } }),
  });
  assert.equal(await customerFor(again.api, 'a@b.co', 'u1'), 'ctm_old');
  const down = fake({ 'POST /customers': () => ({ status: 500, json: {} }) });
  await assert.rejects(customerFor(down.api, 'a@b.co', 'u1'), /paddle 500/);
});

test('switching plans changes the one subscription in place, charged now; the same plan sends nothing', async () => {
  const sub = { id: 'sub_1', status: 'active', items: [{ price: { id: 'pri_pro' } }] };
  const { api, calls } = fake({ 'PATCH /subscriptions/sub_1': (b) => ({ json: { data: { ...sub, items: [{ price: { id: b.items[0].price_id } }] } } }) });
  const after = await switchPlan(api, sub, 'pri_max');
  assert.deepEqual(calls, [['PATCH', '/subscriptions/sub_1', { items: [{ price_id: 'pri_max', quantity: 1 }], proration_billing_mode: 'prorated_immediately' }]]);
  assert.equal(planFor([{ status: after.status, prices: after.items.map((i) => i.price.id) }], 'pri_max', 'pri_plus'), 'max');
  assert.equal(await switchPlan(api, sub, 'pri_pro'), sub);
  assert.equal(calls.length, 1);
});

test('open subscriptions: an ended one of the same customer never counts, even if Paddle returns it', async () => {
  const api = async () => ({ data: [{ id: 'sub_old', status: 'canceled', items: [] }, { id: 'sub_now', status: 'active', items: [] }] });
  assert.deepEqual((await openSubscriptions(api, 'ctm_1')).map((s) => s.id), ['sub_now']);
});
