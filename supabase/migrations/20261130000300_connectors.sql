-- Connectors (Google Calendar + Drive). Server-only tables: users can't read or write them.

-- The user's Google refresh token, encrypted by the server (AES-GCM, key in the CONNECTOR_KEY secret).
create table public.connector_tokens (
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('google')),
  refresh text not null,
  email text,
  connected_at timestamptz not null default now(),
  primary key (user_id, provider)
);
alter table public.connector_tokens enable row level security;

-- One-time values that tie Google's answer back to the MouseGuide account that started it (10 minutes).
create table public.oauth_states (
  state text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,
  created_at timestamptz not null default now()
);
alter table public.oauth_states enable row level security;

-- The functions may also read the connector secrets from the Vault.
create or replace function public.app_secret(p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = p_name and p_name in ('GEMINI_API_KEY', 'ANTHROPIC_API_KEY', 'CONNECTOR_KEY', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET')
  limit 1;
$$;
revoke execute on function public.app_secret(text) from public, anon, authenticated;
grant execute on function public.app_secret(text) to service_role;
