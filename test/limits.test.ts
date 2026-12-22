// Runs the real migration in an in-memory Postgres to check the daily limit and step cap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { ALICE, BOB, db } from './db.ts';

const start = async (pg: PGlite, user: string) =>
  (await pg.query<{ id: string | null }>('select public.start_task($1) as id', [user])).rows[0].id;
const step = async (pg: PGlite, task: string, user: string) =>
  (await pg.query<{ ok: boolean }>('select public.step_task($1, $2) as ok', [task, user])).rows[0].ok;

test('steps are capped at 40, owner-only, and expire after an hour', async () => {
  const pg = await db();
  const task = (await start(pg, ALICE))!;
  assert.equal(await step(pg, task, BOB), false); // someone else's task
  for (let i = 0; i < 40; i++) assert.equal(await step(pg, task, ALICE), true);
  assert.equal(await step(pg, task, ALICE), false);
  const old = (await start(pg, ALICE))!;
  await pg.exec(`update public.tasks set created_at = now() - interval '2 hours' where id = '${old}'`);
  assert.equal(await step(pg, old, ALICE), false);
});

test('signed-in users cannot call the limit functions directly', async () => {
  const pg = await db();
  const r = await pg.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.start_task(uuid)', 'execute') as ok`);
  assert.equal(r.rows[0].ok, false);
});

test('only the server can read API keys from the Vault, and only the app\'s own', async () => {
  const pg = await db();
  const can = async (role: string) =>
    (await pg.query<{ ok: boolean }>(`select has_function_privilege('${role}', 'public.app_secret(text)', 'execute') as ok`)).rows[0].ok;
  assert.equal(await can('anon'), false);
  assert.equal(await can('authenticated'), false);
  assert.equal(await can('service_role'), true);
  const read = async (name: string) => (await pg.query<{ v: string | null }>('select public.app_secret($1) as v', [name])).rows[0].v;
  assert.equal(await read('GEMINI_API_KEY'), 'test-key');
  assert.equal(await read('OTHER'), null); // not on the allowlist
});

test('error reports: stored for the user, capped at 50 a day, fields trimmed', async () => {
  const pg = await db();
  const rep = async (msg: string) => (await pg.query<{ ok: boolean }>(
    "select public.report_error($1, '0.2.0', 'darwin 15', 'crash', $2, 'stack') as ok", [ALICE, msg])).rows[0].ok;
  assert.equal(await rep('x'.repeat(900)), true);
  const len = (await pg.query<{ n: number }>('select length(message) as n from public.app_errors limit 1')).rows[0].n;
  assert.equal(len, 500);
  for (let i = 0; i < 49; i++) await rep('again');
  assert.equal(await rep('one too many'), false);
  const can = (await pg.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.report_error(uuid, text, text, text, text, text)', 'execute') as ok`)).rows[0].ok;
  assert.equal(can, false);
});

test('users can only read their own plan: no other table access, no writes anywhere', async () => {
  const pg = await db();
  const r = await pg.query<{ t: string; role: string; priv: string }>(`
    select c.relname as t, r.role, p.priv from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated')) r(role)
    cross join (values ('select'), ('insert'), ('update'), ('delete')) p(priv)
    where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege(r.role, c.oid, p.priv)`);
  assert.deepEqual(r.rows.map((x) => `${x.role} ${x.priv} ${x.t}`), ['authenticated select profiles']);
});

test('dashboard PIN: only admins, hashed, locked for 15 minutes after 5 wrong tries', async () => {
  const pg = await db();
  const pin = async (user: string, p: string) => (await pg.query<{ r: string }>('select public.admin_check_pin($1, $2) as r', [user, p])).rows[0].r;
  assert.equal(await pin(BOB, '123456'), 'not_admin');
  await pg.query('insert into public.admins (user_id) values ($1)', [ALICE]);
  assert.equal(await pin(ALICE, '123456'), 'no_pin');
  assert.equal((await pg.query<{ ok: boolean }>("select public.admin_set_pin($1, '12ab') as ok", [ALICE])).rows[0].ok, false);
  assert.equal((await pg.query<{ ok: boolean }>("select public.admin_set_pin($1, '482916') as ok", [ALICE])).rows[0].ok, true);
  assert.doesNotMatch((await pg.query<{ h: string }>('select pin_hash as h from public.admins')).rows[0].h, /482916/);
  assert.equal(await pin(ALICE, '482916'), 'ok');
  for (let i = 0; i < 4; i++) assert.equal(await pin(ALICE, '000000'), 'wrong');
  assert.equal(await pin(ALICE, '482916'), 'ok'); // a correct PIN resets the count
  for (let i = 0; i < 5; i++) assert.equal(await pin(ALICE, '000000'), 'wrong');
  assert.equal(await pin(ALICE, '482916'), 'locked'); // even the right PIN, for 15 minutes
  await pg.query("update public.admins set locked_until = now() - interval '1 second'");
  assert.equal(await pin(ALICE, '482916'), 'ok');
  for (const f of ['admin_check_pin(uuid, text)', 'admin_set_pin(uuid, text)', 'admin_stats(integer)', 'note_own_key(uuid)']) {
    const r = await pg.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.${f}', 'execute') as ok`);
    assert.equal(r.rows[0].ok, false, f);
  }
});

test('dashboard stats: totals, daily usage, limit hits, own-key users, recent users and errors', async () => {
  const pg = await db();
  await pg.exec(`
    update auth.users set email = 'alice@example.com', email_confirmed_at = now();
    insert into public.profiles (id, plan) values ('${BOB}', 'pro');
    insert into public.chat_usage (user_id, day, count) values ('${ALICE}', (now() at time zone 'utc')::date, 31), ('${BOB}', (now() at time zone 'utc')::date, 4);
    insert into public.tasks (user_id) select '${ALICE}' from generate_series(1, 5);
    insert into public.own_key_usage (user_id) values ('${BOB}');
    insert into public.app_errors (user_id, version, os, kind, message) values ('${ALICE}', '0.2.0', 'win32', 'crash', 'boom');
    insert into public.ai_usage (user_id, kind, cost, tokens) values ('${ALICE}', 'chat', 70000, 25000), ('${BOB}', 'chat', 2500000, 900000);
    insert into public.profiles (id, plan) values ('${ALICE}', 'max') on conflict (id) do update set plan = 'max';
    update public.profiles set plan = 'pro' where id = '${BOB}';
    insert into public.chat_ratings (user_id, chat_id, liked, reason) values ('${ALICE}', gen_random_uuid(), true, null), ('${ALICE}', gen_random_uuid(), false, 'slow'), ('${BOB}', gen_random_uuid(), false, null);
    select public.reserve_usage('${BOB}', 'chat', 0); -- Pro's weekly limit is used up: refused, and counted
  `);
  const s = (await pg.query<{ s: any }>('select public.admin_stats(7) as s')).rows[0].s;
  assert.deepEqual(s.totals, { users: 2, confirmed: 2, pro: 1, max: 1, free: 0 });
  assert.equal(s.daily.length, 7);
  const today = s.daily[6];
  assert.equal(today.messages, 35);
  assert.equal(today.guides, 5);
  assert.equal(today.tokens, 925_000);
  assert.equal(today.cost, 2.57);
  assert.equal(today.limit_hit, 1);
  assert.equal(today.own_key, 1);
  assert.equal(today.active, 2);
  assert.equal(today.errors, 1);
  assert.deepEqual([today.likes, today.dislikes], [1, 2]);
  assert.deepEqual(s.dislike_reasons, { wrong: 0, unclear: 0, slow: 1 });
  assert.equal(today.signups, 2);
  assert.equal(s.recent_users.length, 2);
  assert.equal(s.recent_errors[0].message, 'boom');
  assert.equal('user_id' in s.recent_errors[0], false);
  // It reads auth.users, which only its owner may do on Supabase: it must run with its owner's rights.
  assert.equal((await pg.query<{ d: boolean }>("select prosecdef as d from pg_proc where proname = 'admin_stats'")).rows[0].d, true);
});

const reserve = async (pg: PGlite, u: string, est = 0, question = false, kind = 'chat') =>
  Number((await pg.query<{ r: string }>('select public.reserve_usage($1, $2, $3, $4) as r', [u, kind, est, question])).rows[0].r);
const settle = (pg: PGlite, id: number, cost: number, tokens = 0, failed = false) => pg.query('select public.settle_usage($1, $2, $3, $4)', [id, cost, tokens, failed]);
const setPlan = (pg: PGlite, u: string, plan: string) =>
  pg.query('insert into public.profiles (id, plan) values ($1, $2) on conflict (id) do update set plan = excluded.plan', [u, plan]);
// Tests that age rows by hours need a week that began long enough ago, whatever day they run on.
const midWeek = (pg: PGlite) => pg.exec("create or replace function public.week_start(p_at timestamptz default now()) returns timestamptz language sql stable as $$ select p_at - interval '6 days' $$");
const age = (pg: PGlite, interval: string) => pg.exec(`update public.ai_usage set at = at - interval '${interval}'`);

test('plans: Free, Plus, Pro and Max limits per 4 hours and per week, in µ$', async () => {
  const pg = await db();
  const lim = async (p: string) => (await pg.query<any>('select window_cost::int as w, week_cost::int as k, questions as q from public.plan_limits($1)', [p])).rows[0];
  assert.deepEqual(await lim('free'), { w: 100_000, k: 500_000, q: 20 });
  assert.deepEqual(await lim('plus'), { w: 450_000, k: 900_000, q: 75 });
  assert.deepEqual(await lim('pro'), { w: 620_000, k: 1_230_000, q: null });
  assert.deepEqual(await lim('max'), { w: 2_480_000, k: 4_960_000, q: null });
  await assert.rejects(setPlan(pg, ALICE, 'ultra')); // only the four plans exist
});

test('Plus: 75 questions a day, then refused; and never more AI than the price pays for', async () => {
  const pg = await db();
  await setPlan(pg, ALICE, 'plus');
  for (let i = 0; i < 75; i++) await settle(pg, await reserve(pg, ALICE, 0, true), 1_000);
  assert.equal(await reserve(pg, ALICE, 0, true), -4);
  const week = (await pg.query<any>("select week_cost::int as k from public.plan_limits('plus')")).rows[0].k * 1.1 / 1e6;
  assert.ok(week * 4.42 < 6.9 * 0.95 - 0.5); // the price, less Paddle's 5% + $0.50
});

test('the 4-hour limit stops new calls once reached, and frees up as use rolls out of the window', async () => {
  const pg = await db();
  const id = await reserve(pg, ALICE);
  assert.ok(id > 0);
  await settle(pg, id, 100_000, 4000);
  assert.equal(await reserve(pg, ALICE), -1);
  assert.ok(await reserve(pg, BOB) > 0); // per user
  await age(pg, '4 hours 1 minute');
  assert.ok(await reserve(pg, ALICE) > 0);
});

test('the week starts on Sunday at 09:00 UTC', async () => {
  const pg = await db();
  const start = async (at: string) => (await pg.query<{ s: Date }>('select public.week_start($1) as s', [at])).rows[0].s.toISOString();
  assert.equal(await start('2026-12-13T08:59:59Z'), '2026-12-06T09:00:00.000Z');
  assert.equal(await start('2026-12-13T09:00:00Z'), '2026-12-13T09:00:00.000Z');
  assert.equal(await start('2026-12-14T00:00:00Z'), '2026-12-13T09:00:00.000Z'); // Monday, where date_trunc's own week starts
  assert.equal(await start('2026-12-20T10:59:00+02:00'), '2026-12-13T09:00:00.000Z');
  assert.equal(await start('2027-01-03T09:00:00Z'), '2027-01-03T09:00:00.000Z');
});

test('the reset clears the week, but use from just before it still counts in the 4 hours', async () => {
  const pg = await db();
  await settle(pg, await reserve(pg, ALICE), 500_000);
  await age(pg, '1 hour');
  await pg.exec("create or replace function public.week_start(p_at timestamptz default now()) returns timestamptz language sql stable as $$ select p_at - interval '30 minutes' $$");
  assert.equal(await reserve(pg, ALICE), -1); // not -2: the week is new
  await age(pg, '3 hours 1 minute');
  assert.ok(await reserve(pg, ALICE) > 0);
});

test('the weekly limit holds across 4-hour windows, resets with the week, and follows the plan', async () => {
  const pg = await db();
  await midWeek(pg);
  for (let i = 0; i < 5; i++) { await settle(pg, await reserve(pg, ALICE), 100_000); await age(pg, '5 hours'); }
  assert.equal(await reserve(pg, ALICE), -2); // 500,000 used this week, though the 4-hour window is empty
  await setPlan(pg, ALICE, 'pro');
  assert.ok(await reserve(pg, ALICE) > 0);  // upgrading lifts it at once
  await setPlan(pg, ALICE, 'free');
  await age(pg, '7 days');
  assert.ok(await reserve(pg, ALICE) > 0);  // a week later it has reset
});

test('Free: 20 questions a UTC day, chat messages and new live guides alike; failures give theirs back', async () => {
  const pg = await db();
  for (let i = 0; i < 12; i++) await settle(pg, await reserve(pg, ALICE, 0, true), 10);
  for (let i = 0; i < 8; i++) await settle(pg, await reserve(pg, ALICE, 0, true, 'guide'), 10);
  assert.equal(await reserve(pg, ALICE, 0, true), -4);
  assert.equal(await reserve(pg, ALICE, 0, true, 'guide'), -4);
  assert.ok(await reserve(pg, ALICE, 0, false, 'guide') > 0); // the next step of a guide already running isn't a question
  await settle(pg, 1, 0, 0, true);                             // the first one failed on our side: it's given back
  assert.ok(await reserve(pg, ALICE, 0, true) > 0);
  assert.equal(await reserve(pg, ALICE, 0, true), -4);
  // Parallel questions are counted under the lock: never a 21st.
  const burst = await Promise.all(Array.from({ length: 10 }, () => reserve(pg, ALICE, 0, true)));
  assert.ok(burst.every((x) => x === -4));
  await pg.exec("update public.ai_usage set at = ((now() at time zone 'utc')::date)::timestamp at time zone 'utc' - interval '1 second'");
  assert.ok(await reserve(pg, ALICE, 0, true) > 0);            // yesterday's questions don't count
  await setPlan(pg, BOB, 'pro');
  for (let i = 0; i < 25; i++) assert.ok(await reserve(pg, BOB, 0, true) > 0); // paid plans count cost only
});

test('reservations count before the AI answers: parallel calls cannot overspend the week by more than 10%', async () => {
  const pg = await db();
  await midWeek(pg);
  await setPlan(pg, ALICE, 'pro');
  // Twenty calls at once, each possibly costing $0.20: reserved one at a time under a lock.
  const burst = () => Promise.all(Array.from({ length: 20 }, () => reserve(pg, ALICE, 200_000)));
  let ids = await burst();
  assert.equal(ids.filter((x) => x > 0).length, 4);              // the 4-hour $0.62 is reached after 4 (0.80)
  assert.ok(ids.filter((x) => x < 0).every((x) => x === -1));
  await pg.exec('update public.ai_usage set settled = true'); // they really cost that much
  await age(pg, '4 hours 1 minute');
  ids = await burst();
  assert.equal(ids.filter((x) => x > 0).length, 2);              // the week: 0.80 + 2 x 0.20 = 1.20; a 3rd would pass 1.353
  assert.ok(ids.filter((x) => x < 0).every((x) => x === -3));
  const reserved = Number((await pg.query<{ n: string }>('select sum(cost) as n from public.ai_usage')).rows[0].n);
  assert.ok(reserved <= 1_230_000 * 1.1);
  await pg.exec('update public.ai_usage set cost = 20000');      // they really cost $0.02 each: the rest comes back
  assert.ok(await reserve(pg, ALICE, 200_000) > 0);
});

test('a call that never reports back stops blocking its user after 10 minutes, without becoming free', async () => {
  const pg = await db();
  await midWeek(pg);
  const cost = async (id: number) => (await pg.query<{ cost: string; question: boolean }>('select cost::int, question from public.ai_usage where id = $1', [id])).rows[0];
  const lost = [await reserve(pg, ALICE, 43_000, true), await reserve(pg, ALICE, 43_000, true), await reserve(pg, ALICE, 43_000, true)];
  const bobs = await reserve(pg, BOB, 43_000, true);
  assert.equal(await reserve(pg, ALICE, 43_000, true), -1);
  await age(pg, '9 minutes');
  assert.equal(await reserve(pg, ALICE, 43_000, true), -1); // it may still be running
  await age(pg, '2 minutes');
  const next = await reserve(pg, ALICE, 43_000, true);
  assert.ok(next > 0);
  for (const id of lost) assert.deepEqual(await cost(id), { cost: 10_750, question: false }); // a quarter, once
  assert.deepEqual(await cost(bobs), { cost: 43_000, question: true }); // only the user's own calls
  await settle(pg, next, 1_354, 900);
  await age(pg, '11 minutes');
  await settle(pg, lost[0], 5_000, 100); // a late answer still counts at its real cost
  assert.ok(await reserve(pg, ALICE, 0) > 0);
  assert.deepEqual([(await cost(lost[0])).cost, (await cost(lost[1])).cost, (await cost(next)).cost], [5_000, 10_750, 1_354]);
});

test('a call that could cost more than the week has left is refused with its own reason, small ones still pass', async () => {
  const pg = await db();
  await midWeek(pg);
  await setPlan(pg, ALICE, 'pro');
  const id = await reserve(pg, ALICE);
  await settle(pg, id, 1_100_000);
  await age(pg, '5 hours');
  assert.equal(await reserve(pg, ALICE, 300_000), -3); // 1.10 + 0.30 > 1.353
  assert.ok(await reserve(pg, ALICE, 100_000) > 0);    // 1.10 + 0.10 fits
});

test('nonsense amounts cannot give budget back; refusals are recorded for the dashboard', async () => {
  const pg = await db();
  const id = await reserve(pg, ALICE, -500);
  await settle(pg, id, -9_000_000, -5);
  const row = (await pg.query<any>('select cost::int as c, tokens::int as t from public.ai_usage where id = $1', [id])).rows[0];
  assert.deepEqual(row, { c: 0, t: 0 });
  await settle(pg, await reserve(pg, ALICE, 0, true), 120_000);
  assert.equal(await reserve(pg, ALICE, 0, true), -1);
  assert.equal((await pg.query<any>('select count(*)::int as n from public.limit_hits')).rows[0].n, 1);
  assert.equal((await pg.query<any>('select sum(count)::int as n from public.chat_usage')).rows[0].n, 1); // only the chat that ran counts
});

test('only the server can reserve, record or start tasks; users cannot read usage rows', async () => {
  const pg = await db();
  for (const f of ['reserve_usage(uuid, text, bigint, boolean)', 'settle_usage(bigint, bigint, bigint, boolean)', 'start_task(uuid)', 'plan_limits(text)', 'usage_free_at(uuid, interval, bigint)', 'questions_today(uuid)', 'week_start(timestamp with time zone)', 'step_task(uuid, uuid)']) {
    assert.equal((await pg.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.${f}', 'execute') as ok`)).rows[0].ok, false, f);
  }
  assert.equal((await pg.query<{ ok: boolean }>(`select has_function_privilege('service_role', 'public.reserve_usage(uuid, text, bigint, boolean)', 'execute') as ok`)).rows[0].ok, true);
});

test('my_usage shows only the signed-in user: plan, both windows with when they free up, 30 days of tokens', async () => {
  const pg = await db();
  await settle(pg, await reserve(pg, ALICE, 0, true), 100_100, 1200);
  await settle(pg, await reserve(pg, BOB), 999, 999);
  await pg.exec(`create or replace function auth.uid() returns uuid language sql as $$ select '${ALICE}'::uuid $$`);
  const u = (await pg.query<{ u: any }>('select public.my_usage() as u')).rows[0].u;
  assert.equal(u.plan, 'free');
  assert.equal(u.window.used, 100_100);
  assert.equal(u.window.limit, 100_000);
  const freeAt = new Date(u.window.free_at).getTime() - Date.now();
  assert.ok(freeAt > 3.9 * 3600e3 && freeAt <= 4 * 3600e3, String(freeAt)); // over the limit: frees up in ~4 hours
  assert.deepEqual([u.week.used, u.week.limit, u.week.free_at], [100_100, 500_000, null]);
  const reset = new Date(u.week.next_at);
  assert.ok(reset.getTime() > Date.now() && reset.getTime() - Date.now() <= 7 * 864e5 && /T09:00:00/.test(reset.toISOString()) && reset.getUTCDay() === 0, u.week.next_at); // the next Sunday, 09:00 UTC
  await pg.query('update public.ai_usage set cost = 500000 where user_id = $1', [ALICE]);
  const full = (await pg.query<{ u: any }>('select public.my_usage() as u')).rows[0].u.week;
  assert.deepEqual([full.used, full.free_at], [500_000, full.next_at]); // reached: it frees up at the reset
  await pg.query('update public.ai_usage set cost = 100100 where user_id = $1', [ALICE]);
  assert.deepEqual(u.questions, { used: 1, limit: 20, free_at: null });
  assert.equal(u.today.chat, 1200); // older apps still find their fields
  assert.equal(u.budget, 1_000_000);
  assert.ok(new Date(u.resets_at).getTime() > Date.now());
  assert.equal(u.days.length, 30);
  assert.equal(u.days[29].chat, 1200);
  const set = async (p: object) => (await pg.query<{ ok: boolean }>('select public.update_my_profile($1) as ok', [JSON.stringify(p)])).rows[0].ok;
  assert.equal(await set({ display_name: ' Alex ', avatar_color: '#2f5da8', avatar_emoji: '🦊', about: 'Teacher, uses a Mac', plan: 'max' }), true);
  const row = (await pg.query<any>('select plan, display_name, avatar_color, avatar_emoji, about from public.profiles where id = $1', [ALICE])).rows[0];
  assert.deepEqual(row, { plan: 'free', display_name: 'Alex', avatar_color: '#2f5da8', avatar_emoji: '🦊', about: 'Teacher, uses a Mac' });
  assert.equal(await set({ display_name: 'x'.repeat(51) }), false);
  assert.equal(await set({ avatar_color: 'red; drop table' }), false);
  assert.equal(await set({ about: 'y'.repeat(1001) }), false);
  assert.equal(await set({ display_name: '' }), true);
  assert.equal((await pg.query<any>('select display_name from public.profiles where id = $1', [ALICE])).rows[0].display_name, null);
  assert.equal((await pg.query<{ ok: boolean }>(`select has_function_privilege('anon', 'public.update_my_profile(jsonb)', 'execute') as ok`)).rows[0].ok, false);
  assert.equal((await pg.query<{ ok: boolean }>(`select has_function_privilege('anon', 'public.my_usage()', 'execute') as ok`)).rows[0].ok, false);
});

test('family help: a one-time code links two people; only the helper sends, only the helpee collects, once', async () => {
  const pg = await db();
  const as = (u: string | null) => pg.exec(`create or replace function auth.uid() returns uuid language sql as $$ select ${u ? `'${u}'` : 'null'}::uuid $$`);
  const one = async <T>(sql: string, args: unknown[] = []) => (await pg.query<{ v: T }>(`select ${sql} as v`, args)).rows[0].v;
  await pg.exec(`update auth.users set email = 'alice@example.com' where id = '${ALICE}'; update auth.users set email = 'bob@example.com' where id = '${BOB}'`);

  await as(ALICE);
  const code = await one<string>('public.family_code()');
  assert.match(code, /^[2-9A-HJ-NP-Z]{8}$/);
  assert.equal(await one('public.family_join($1)', [code]), null); // not your own code
  assert.equal(await one('public.family_send($1, $2)', [BOB, 'Open Mail']), false); // not linked

  await as(BOB);
  assert.equal(await one('public.family_join($1)', ['WRONGCOD']), null);
  assert.equal(await one('public.family_join($1)', [` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `]), 'alice'); // spaces, dash, case
  assert.equal(await one('public.family_join($1)', [code]), null); // used up
  assert.deepEqual(await one('public.family_list()'), { helpers: [], helping: [{ id: ALICE, name: 'alice' }] });
  assert.equal(await one('public.family_send($1, $2)', [ALICE, '  Attach a photo to an email  ']), true);
  assert.equal(await one('public.family_send($1, $2)', [ALICE, 'x'.repeat(301)]), false);
  assert.equal(await one('public.family_send($1, $2)', [ALICE, '   ']), false);
  assert.equal((await pg.query('select * from public.family_inbox()')).rows.length, 0); // Bob's own inbox is empty

  await as(ALICE);
  assert.deepEqual(await one('public.family_list()'), { helpers: [{ id: BOB, name: 'bob' }], helping: [] });
  assert.equal(await one('public.family_send($1, $2)', [BOB, 'Hi']), false); // Alice is helped, not a helper
  const got = (await pg.query<any>('select task, from_name from public.family_inbox()')).rows;
  assert.deepEqual(got, [{ task: 'Attach a photo to an email', from_name: 'bob' }]);
  assert.equal((await pg.query('select * from public.family_inbox()')).rows.length, 0); // handed out once

  await as(BOB);
  for (let i = 1; i < 20; i++) assert.equal(await one('public.family_send($1, $2)', [ALICE, `Task ${i}`]), true);
  assert.equal(await one('public.family_send($1, $2)', [ALICE, 'One too many']), false); // 20 a day
  await pg.exec(`update public.help_requests set created_at = now() - interval '2 days' where task = 'Task 1'`);

  await as(ALICE);
  assert.equal((await pg.query('select * from public.family_inbox()')).rows.length, 18); // the old one is dropped
  await one('public.family_remove($1)', [BOB]);
  assert.deepEqual(await one('public.family_list()'), { helpers: [], helping: [] });
  await as(BOB);
  assert.equal(await one('public.family_send($1, $2)', [ALICE, 'After removal']), false);

  const expired = await (async () => { await as(ALICE); return one<string>('public.family_code()'); })();
  await pg.exec(`update public.help_codes set expires_at = now() - interval '1 second'`);
  await as(BOB);
  assert.equal(await one('public.family_join($1)', [expired]), null); // after 15 minutes

  await as(null);
  await assert.rejects(pg.query('select public.family_code()'), /auth/);
  const can = async (role: string, fn: string) => (await pg.query<{ ok: boolean }>(`select has_function_privilege('${role}', '${fn}', 'execute') as ok`)).rows[0].ok;
  assert.equal(await can('anon', 'public.family_inbox()'), false);
  assert.equal(await can('authenticated', 'public.family_inbox()'), true);
  assert.equal(await can('authenticated', 'public.family_name(uuid)'), false);
  for (const t of ['help_codes', 'helpers', 'help_requests']) {
    assert.equal((await pg.query<{ ok: boolean }>(`select has_table_privilege('authenticated', 'public.${t}', 'select') as ok`)).rows[0].ok, false, t);
  }
});

test('chat ratings: one per chat, changeable, known reasons only, 50 chats a day, signed-in people only', async () => {
  const pg = await db();
  const as = (id: string | null) => pg.exec(`create or replace function auth.uid() returns uuid language sql as 'select ${id ? `''${id}''` : 'null'}::uuid'`);
  const chat = '11111111-1111-4111-8111-111111111111';
  const rate = async (id: string, liked: boolean, reason: string | null = null) => (await pg.query<{ ok: boolean }>('select public.rate_chat($1, $2, $3) as ok', [id, liked, reason])).rows[0].ok;
  const rows = async () => (await pg.query<any>('select user_id, liked, reason from public.chat_ratings order by user_id')).rows;
  await assert.rejects(rate(chat, true), /auth/);
  await as(ALICE);
  assert.equal(await rate(chat, false), true);
  assert.equal(await rate(chat, false, 'unclear'), true);
  assert.deepEqual(await rows(), [{ user_id: ALICE, liked: false, reason: 'unclear' }]);
  await assert.rejects(rate(chat, false, 'anything else'), /check/);
  await as(BOB); // the same chat id from someone else is their own rating
  assert.equal(await rate(chat, true), true);
  assert.deepEqual((await rows()).map((r) => r.liked), [false, true]);
  await as(ALICE);
  for (let i = 1; i < 50; i++) assert.equal(await rate(crypto.randomUUID(), true), true);
  assert.equal(await rate(crypto.randomUUID(), true), false); // the 51st chat today
  assert.equal(await rate(chat, true), true); // changing an earlier one still works
  const can = async (what: string) => (await pg.query<{ ok: boolean }>(`select ${what} as ok`)).rows[0].ok;
  assert.equal(await can("has_function_privilege('anon', 'public.rate_chat(uuid, boolean, text)', 'execute')"), false);
  assert.equal(await can("has_function_privilege('authenticated', 'public.rate_chat(uuid, boolean, text)', 'execute')"), true);
  assert.equal(await can("has_table_privilege('authenticated', 'public.chat_ratings', 'select')"), false);
});

test('old AI calls become daily totals: what people and the owner see stays the same, and the limits too', async () => {
  const pg = await db();
  await pg.exec(`create or replace function auth.uid() returns uuid language sql as $$select '${ALICE}'::uuid$$`);
  await pg.exec(`insert into public.ai_usage (user_id, kind, cost, tokens, at, settled)
    select u::uuid, case when k % 3 = 0 then 'guide' else 'chat' end, k, k * 10, now() - k * interval '5 hours', true from generate_series(1, 200) k, unnest(array['${ALICE}', '${BOB}']) u`);
  const seen = async () => {
    const u = (await pg.query<any>('select public.my_usage() as v')).rows[0].v;
    const a = (await pg.query<any>('select public.admin_stats(90) as v')).rows[0].v;
    return { days: u.days, week: u.week.used, window: u.window.used, owner: a.daily.map((d: any) => [d.day, d.tokens, d.cost]) };
  };
  const rows = async (t: string, id: string) => Number((await pg.query<any>(`select count(*) n from public.${t} where user_id = $1`, [id])).rows[0].n);
  const before = await seen();
  assert.equal(before.days.length, 30);
  assert.ok(before.days[5].chat > 0 && before.days[5].guide > 0);
  for (let i = 0; i < 2; i++) { // twice: nothing is counted again
    await pg.query('select public.sum_old_usage($1)', [ALICE]);
    assert.deepEqual(await seen(), before);
  }
  assert.ok(await rows('ai_usage', ALICE) < 60);
  assert.equal(await rows('ai_usage', BOB), 200); // only the person asking
  // A call that lands on a day already added up joins it.
  await pg.query(`insert into public.ai_usage (user_id, kind, cost, tokens, at, settled) values ($1, 'chat', 5, 7, now() - interval '20 days', true)`, [ALICE]);
  const id = (await pg.query<any>(`select public.reserve_usage($1, 'chat', 0, false) as v`, [ALICE])).rows[0].v; // what every question does
  assert.ok(Number(id) > 0);
  const total = (days: any[]) => days.reduce((n, d) => n + d.chat, 0);
  assert.equal(total((await seen()).days), total(before.days) + 7);
  assert.equal(await rows('usage_days', BOB), 0);
});
