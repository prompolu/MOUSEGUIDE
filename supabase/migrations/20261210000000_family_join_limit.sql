-- A family code is 8 characters and lives 15 minutes. With very many users, many codes are live at once, so unlimited
-- guessing could eventually join a stranger's family. At most 10 wrong codes an hour per account; past that every code
-- is refused (the app shows "wrong code") until the hour has passed.
create table public.family_join_tries (
  user_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now()
);
create index family_join_tries_user_at on public.family_join_tries (user_id, at);
alter table public.family_join_tries enable row level security; -- no policies: only the functions below use it

create or replace function public.family_join(p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  them uuid;
begin
  if me is null then raise exception 'auth'; end if;
  perform pg_advisory_xact_lock(hashtext('family-join:' || me::text)); -- parallel guesses count one at a time
  delete from public.family_join_tries where user_id = me and at < now() - interval '1 hour';
  if (select count(*) from public.family_join_tries where user_id = me) >= 10 then return null; end if;
  delete from public.help_codes
  where code = upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')) and expires_at > now() and helpee <> me
  returning helpee into them;
  if them is null then
    insert into public.family_join_tries (user_id) values (me);
    return null;
  end if;
  insert into public.helpers (helpee, helper) values (them, me) on conflict do nothing;
  return public.family_name(them);
end $$;
