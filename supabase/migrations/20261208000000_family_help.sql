-- Family help: someone (the helper) sends a task, such as "attach a photo to an email", to a family member's
-- MouseGuide (the helpee), which offers to guide them through it live. Nobody sees or controls anyone's screen.
-- The helpee gives the helper a one-time code; after that the helper can send tasks until either removes the link.
-- Server-only tables: users reach them only through the functions below, which act for auth.uid().

create table public.help_codes (
  helpee uuid primary key references auth.users (id) on delete cascade,
  code text not null unique check (code ~ '^[2-9A-HJ-NP-Z]{8}$'),
  expires_at timestamptz not null
);
alter table public.help_codes enable row level security;

create table public.helpers (
  helpee uuid not null references auth.users (id) on delete cascade,
  helper uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (helpee, helper),
  check (helpee <> helper)
);
create index helpers_helper on public.helpers (helper);
alter table public.helpers enable row level security;

create table public.help_requests (
  id uuid primary key default gen_random_uuid(),
  helpee uuid not null,
  helper uuid not null,
  from_name text not null,
  task text not null check (char_length(task) between 1 and 300),
  created_at timestamptz not null default now(),
  delivered boolean not null default false, -- kept for a day after, so it still counts toward the daily limit
  foreign key (helpee, helper) references public.helpers (helpee, helper) on delete cascade
);
create index help_requests_helpee on public.help_requests (helpee);
create index help_requests_helper on public.help_requests (helper, created_at);
alter table public.help_requests enable row level security;

-- What the other person sees: the name they chose in their profile, else the start of their email.
create function public.family_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select display_name from public.profiles where id = p_user),
                  (select split_part(email, '@', 1) from auth.users where id = p_user), '?');
$$;

-- The helpee's code: 8 characters from 32 easy-to-read ones (no 0/O, 1/I), 40 random bits, valid 15 minutes.
-- Guessing one in that time would take about a trillion tries. A new code replaces the old one.
create function public.family_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  b bytea := uuid_send(gen_random_uuid());
  c text := '';
  i int;
begin
  if me is null then raise exception 'auth'; end if;
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop -- bytes 6 and 8 carry the uuid's fixed version bits
    c := c || substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', get_byte(b, i) % 32 + 1, 1);
  end loop;
  insert into public.help_codes (helpee, code, expires_at) values (me, c, now() + interval '15 minutes')
  on conflict (helpee) do update set code = excluded.code, expires_at = excluded.expires_at;
  return c;
end $$;

-- The helper enters the code: it's used up, and the two are linked. Returns the helpee's name, or null.
create function public.family_join(p_code text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  them uuid;
begin
  if me is null then raise exception 'auth'; end if;
  delete from public.help_codes
  where code = upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')) and expires_at > now() and helpee <> me
  returning helpee into them;
  if them is null then return null; end if;
  insert into public.helpers (helpee, helper) values (them, me) on conflict do nothing;
  return public.family_name(them);
end $$;

-- Both lists for the settings screen: who can send me tasks, and whom I help.
create function public.family_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'auth'; end if;
  return jsonb_build_object(
    'helpers', coalesce((select jsonb_agg(jsonb_build_object('id', helper, 'name', public.family_name(helper)) order by created_at)
                         from public.helpers where helpee = me), '[]'::jsonb),
    'helping', coalesce((select jsonb_agg(jsonb_build_object('id', helpee, 'name', public.family_name(helpee)) order by created_at)
                         from public.helpers where helper = me), '[]'::jsonb));
end $$;

-- Either side can end the link; tasks still waiting go with it.
create function public.family_remove(p_other uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'auth'; end if;
  delete from public.helpers where (helpee = me and helper = p_other) or (helper = me and helpee = p_other);
end $$;

-- The helper sends a task: only to someone linked to them, at most 20 a day.
create function public.family_send(p_to uuid, p_task text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  t text := btrim(coalesce(p_task, ''));
begin
  if me is null then raise exception 'auth'; end if;
  if char_length(t) not between 1 and 300 then return false; end if;
  if not exists (select 1 from public.helpers where helpee = p_to and helper = me) then return false; end if;
  perform pg_advisory_xact_lock(hashtext('family:' || me::text)); -- two parallel sends can't both take the last one
  delete from public.help_requests where helper = me and created_at < now() - interval '1 day';
  if (select count(*) from public.help_requests where helper = me and created_at > now() - interval '1 day') >= 20 then return false; end if;
  insert into public.help_requests (helpee, helper, from_name, task) values (p_to, me, public.family_name(me), t);
  return true;
end $$;

-- The helpee's app collects its tasks: each is handed out once, and only if under a day old.
create function public.family_inbox() returns table (id uuid, task text, from_name text, created_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'auth'; end if;
  delete from public.help_requests r where r.helpee = me and r.created_at < now() - interval '1 day';
  return query
    with d as (update public.help_requests r set delivered = true where r.helpee = me and not r.delivered
               returning r.id, r.task, r.from_name, r.created_at)
    select d.id, d.task, d.from_name, d.created_at from d order by d.created_at;
end $$;

revoke execute on function public.family_name(uuid) from public, anon, authenticated;
revoke execute on function public.family_code(), public.family_join(text), public.family_list(), public.family_remove(uuid),
  public.family_send(uuid, text), public.family_inbox() from public, anon;
grant execute on function public.family_code(), public.family_join(text), public.family_list(), public.family_remove(uuid),
  public.family_send(uuid, text), public.family_inbox() to authenticated;
