// Runs the real migration in an in-memory Postgres to check the daily limit and step cap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const dir = new URL('../supabase/migrations/', import.meta.url);
const migrations = readdirSync(dir).sort().map((f) => readFileSync(new URL(f, dir), 'utf8'));
const ALICE = '00000000-0000-0000-0000-00000000000a';
const BOB = '00000000-0000-0000-0000-00000000000b';

async function db() {
  const pg = new PGlite({ extensions: { pgcrypto } });
  // Just enough of Supabase's own schema for the migration to run.
  await pg.exec(`
    create role anon; create role authenticated; create role service_role;
    -- Supabase's defaults: every new table in public is fully granted to the API roles.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    create schema vault;
    create table vault.decrypted_secrets (name text, decrypted_secret text);
    insert into vault.decrypted_secrets values ('GEMINI_API_KEY', 'test-key'), ('OTHER', 'nope');
    create schema extensions; create extension pgcrypto schema extensions;
    create schema auth; create table auth.users (id uuid primary key, email text, created_at timestamptz not null default now(), email_confirmed_at timestamptz, last_sign_in_at timestamptz);
    create function auth.uid() returns uuid language sql as 'select null::uuid';
    insert into auth.users values ('${ALICE}'), ('${BOB}');
  `);
  for (const m of migrations) await pg.exec(m);
  return pg;
}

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
    select public.add_tokens('${ALICE}', 'chat', 25000); -- over the free 20,000, far under the old 300,000
  `);
  const s = (await pg.query<{ s: any }>('select public.admin_stats(7) as s')).rows[0].s;
  assert.deepEqual(s.totals, { users: 2, confirmed: 2, pro: 1, free: 1 });
  assert.equal(s.daily.length, 7);
  const today = s.daily[6];
  assert.equal(today.messages, 35);
  assert.equal(today.guides, 5);
  assert.equal(today.tokens, 25_000);
  assert.equal(today.limit_hit, 1);
  assert.equal(today.own_key, 1);
  assert.equal(today.active, 2);
  assert.equal(today.errors, 1);
  assert.equal(today.signups, 2);
  assert.equal(s.recent_users.length, 2);
  assert.equal(s.recent_errors[0].message, 'boom');
  assert.equal('user_id' in s.recent_errors[0], false);
  // It reads auth.users, which only its owner may do on Supabase: it must run with its owner's rights.
  assert.equal((await pg.query<{ d: boolean }>("select prosecdef as d from pg_proc where proname = 'admin_stats'")).rows[0].d, true);
});

const tokensLeft = async (pg: PGlite, u: string) => Number((await pg.query<{ n: string }>('select public.tokens_left($1) as n', [u])).rows[0].n);

test('one daily token allowance for chat and live guides: 20k free, 5M Pro, per user, resets each day', async () => {
  const pg = await db();
  const chat = async (u: string) => (await pg.query<{ ok: boolean }>('select public.use_chat($1) as ok', [u])).rows[0].ok;
  assert.equal(await tokensLeft(pg, ALICE), 20_000);
  assert.equal(await chat(ALICE), true);
  await pg.query("select public.add_tokens($1, 'chat', 15000)", [ALICE]);
  assert.equal(await tokensLeft(pg, ALICE), 5_000);
  await pg.query("select public.add_tokens($1, 'guide', 5000)", [ALICE]);
  assert.equal(await tokensLeft(pg, ALICE), 0);
  assert.equal(await chat(ALICE), false);
  assert.equal(await start(pg, ALICE), null); // the same allowance stops live guides
  assert.equal(await chat(BOB), true);        // per user
  assert.ok(await start(pg, BOB));
  await pg.exec(`insert into public.profiles (id, plan) values ('${ALICE}', 'pro')`);
  assert.equal(await tokensLeft(pg, ALICE), 4_980_000);
  assert.ok(await start(pg, ALICE));
  await pg.exec(`update public.token_usage set day = day - 1`); // yesterday's use doesn't count
  assert.equal(await tokensLeft(pg, BOB), 20_000);
  await pg.query("select public.add_tokens($1, 'chat', -50)", [BOB]); // nonsense amounts can't give tokens back
  assert.equal(await tokensLeft(pg, BOB), 20_000);
  for (const f of ['tokens_left(uuid)', 'add_tokens(uuid, text, integer)', 'use_chat(uuid)', 'start_task(uuid)']) {
    assert.equal((await pg.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.${f}', 'execute') as ok`)).rows[0].ok, false, f);
  }
});

test('my_usage shows only the signed-in user; profiles change only through update_my_profile', async () => {
  const pg = await db();
  await pg.query("select public.add_tokens($1, 'chat', 1200)", [ALICE]);
  await pg.query("select public.add_tokens($1, 'chat', 999)", [BOB]);
  await pg.exec(`create or replace function auth.uid() returns uuid language sql as $$ select '${ALICE}'::uuid $$`);
  const u = (await pg.query<{ u: any }>('select public.my_usage() as u')).rows[0].u;
  assert.equal(u.budget, 20000);
  assert.deepEqual(u.today, { chat: 1200 });
  assert.equal(u.days.length, 30);
  assert.equal(u.days[29].chat, 1200);
  const set = async (p: object) => (await pg.query<{ ok: boolean }>('select public.update_my_profile($1) as ok', [JSON.stringify(p)])).rows[0].ok;
  assert.equal(await set({ display_name: ' Alex ', avatar_color: '#2f5da8', avatar_emoji: '🦊', about: 'Teacher, uses a Mac', plan: 'pro' }), true);
  const row = (await pg.query<any>('select plan, display_name, avatar_color, avatar_emoji, about from public.profiles where id = $1', [ALICE])).rows[0];
  assert.deepEqual(row, { plan: 'free', display_name: 'Alex', avatar_color: '#2f5da8', avatar_emoji: '🦊', about: 'Teacher, uses a Mac' });
  assert.equal(await set({ display_name: 'x'.repeat(51) }), false);
  assert.equal(await set({ avatar_color: 'red; drop table' }), false);
  assert.equal(await set({ about: 'y'.repeat(1001) }), false);
  assert.equal(await set({ display_name: '' }), true);
  assert.equal((await pg.query<any>('select display_name from public.profiles where id = $1', [ALICE])).rows[0].display_name, null);
  assert.equal((await pg.query<{ ok: boolean }>(`select has_function_privilege('anon', 'public.update_my_profile(jsonb)', 'execute') as ok`)).rows[0].ok, false);
});
