-- Crash and error reports from the desktop app: technical details only (no screenshots, questions or answers).
create table public.app_errors (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  version text not null,
  os text not null,
  kind text not null,
  message text not null,
  stack text
);
create index app_errors_user_created on public.app_errors (user_id, created_at);
alter table public.app_errors enable row level security; -- no policies: only the server writes, you read in the dashboard

-- Stores one report unless the user already sent 50 today (a crash loop can't flood the table).
create function public.report_error(p_user uuid, p_version text, p_os text, p_kind text, p_message text, p_stack text) returns boolean
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.app_errors
      where user_id = p_user and created_at > now() - interval '1 day') >= 50 then
    return false;
  end if;
  insert into public.app_errors (user_id, version, os, kind, message, stack)
  values (p_user, left(p_version, 20), left(p_os, 40), left(p_kind, 40), left(p_message, 500), left(p_stack, 2000));
  return true;
end $$;
revoke execute on function public.report_error(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.report_error(uuid, text, text, text, text, text) to service_role;
