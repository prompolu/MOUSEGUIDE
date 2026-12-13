// The real migrations in an in-memory Postgres, for the tests that check the database's own rules.
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const dir = new URL('../supabase/migrations/', import.meta.url);
const migrations = readdirSync(dir).sort().map((f) => readFileSync(new URL(f, dir), 'utf8'));
export const ALICE = '00000000-0000-0000-0000-00000000000a';
export const BOB = '00000000-0000-0000-0000-00000000000b';

export async function db() {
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
