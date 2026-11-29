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
    create role anon; create role authenticated;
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
