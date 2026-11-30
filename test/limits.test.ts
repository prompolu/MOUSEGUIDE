// Runs the real migration in an in-memory Postgres to check the daily limit and step cap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const dir = new URL('../supabase/migrations/', import.meta.url);
const migrations = readdirSync(dir).sort().map((f) => readFileSync(new URL(f, dir), 'utf8'));
const ALICE = '00000000-0000-0000-0000-00000000000a';
const BOB = '00000000-0000-0000-0000-00000000000b';

async function db() {
  const pg = new PGlite();
  // Just enough of Supabase's own schema for the migration to run.
  await pg.exec(`
    create role anon; create role authenticated; create role service_role;
    -- Supabase's defaults: every new table in public is fully granted to the API roles.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    create schema vault;
    create table vault.decrypted_secrets (name text, decrypted_secret text);
    insert into vault.decrypted_secrets values ('GEMINI_API_KEY', 'test-key'), ('OTHER', 'nope');
    create schema auth; create table auth.users (id uuid primary key);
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

test('free users get 5 tasks a day, pro users unlimited', async () => {
  const pg = await db();
  for (let i = 0; i < 5; i++) assert.ok(await start(pg, ALICE));
  assert.equal(await start(pg, ALICE), null);
  assert.ok(await start(pg, BOB)); // limits are per user
  await pg.exec(`insert into public.profiles values ('${ALICE}', 'pro')`);
  assert.ok(await start(pg, ALICE));
  // Yesterday's tasks don't count.
  await pg.exec(`update public.tasks set created_at = now() - interval '1 day' where user_id = '${BOB}'`);
  for (let i = 0; i < 5; i++) assert.ok(await start(pg, BOB));
});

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

test('pro users have a 200-a-day safety cap', async () => {
  const pg = await db();
  await pg.exec(`insert into public.profiles values ('${ALICE}', 'pro')`);
  await pg.exec(`insert into public.tasks (user_id) select '${ALICE}' from generate_series(1, 199)`);
  assert.ok(await start(pg, ALICE));
  assert.equal(await start(pg, ALICE), null);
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

test('chat: 30 messages a day for free, 500 for pro, counted atomically', async () => {
  const pg = await db();
  const use = async (u: string) => (await pg.query<{ ok: boolean }>('select public.use_chat($1) as ok', [u])).rows[0].ok;
  for (let i = 0; i < 30; i++) assert.equal(await use(ALICE), true);
  assert.equal(await use(ALICE), false);
  assert.equal(await use(BOB), true); // per user
  await pg.exec(`insert into public.profiles values ('${ALICE}', 'pro')`);
  assert.equal(await use(ALICE), true);
  const can = (await pg.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.use_chat(uuid)', 'execute') as ok`)).rows[0].ok;
  assert.equal(can, false);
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
