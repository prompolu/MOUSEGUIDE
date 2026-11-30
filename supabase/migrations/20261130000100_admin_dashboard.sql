-- Owner dashboard. Everything here is callable by the server only (the admin function), never by users.

-- Who may open the dashboard, and their backup PIN (bcrypt hash), locked for 15 minutes after 5 wrong tries.
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pin_hash text,
  failed_pins int not null default 0,
  locked_until timestamptz
);
alter table public.admins enable row level security; -- no policies: server only

-- People who used their own Gemini key that day (their requests skip the daily counts, so they're noted here).
create table public.own_key_usage (
  day date not null default (now() at time zone 'utc')::date,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (day, user_id)
);
alter table public.own_key_usage enable row level security;

create function public.note_own_key(p_user uuid) returns void
language sql set search_path = '' as $$
  insert into public.own_key_usage (user_id) values (p_user) on conflict do nothing;
$$;

-- 'ok', 'wrong', 'locked', 'no_pin' or 'not_admin'. A correct PIN resets the counter.
create function public.admin_check_pin(p_user uuid, p_pin text) returns text
language plpgsql set search_path = '' as $$
declare a public.admins;
begin
  select * into a from public.admins where user_id = p_user for update;
  if not found then return 'not_admin'; end if;
  if a.pin_hash is null then return 'no_pin'; end if;
  if a.locked_until > now() then return 'locked'; end if;
  if extensions.crypt(coalesce(p_pin, ''), a.pin_hash) = a.pin_hash then
    update public.admins set failed_pins = 0, locked_until = null where user_id = p_user;
    return 'ok';
  end if;
  update public.admins set failed_pins = failed_pins + 1,
    locked_until = case when failed_pins + 1 >= 5 then now() + interval '15 minutes' end -- stays strict until a correct PIN
  where user_id = p_user;
  return 'wrong';
end $$;

create function public.admin_set_pin(p_user uuid, p_pin text) returns boolean
language plpgsql set search_path = '' as $$
begin
  if p_pin !~ '^[0-9]{6}$' then return false; end if;
  update public.admins set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), failed_pins = 0, locked_until = null
  where user_id = p_user;
  return found;
end $$;

-- All the dashboard's numbers for the last p_days days (UTC), in one call.
create function public.admin_stats(p_days int default 30) returns jsonb
language sql stable set search_path = '' as $$
  with days as (
    select d::date as day from generate_series((now() at time zone 'utc')::date - (least(greatest(p_days, 1), 365) - 1), (now() at time zone 'utc')::date, interval '1 day') d
  ),
  plan as (select u.id, coalesce(p.plan, 'free') as plan from auth.users u left join public.profiles p on p.id = u.id),
  chats as (
    select c.day, c.user_id, least(c.count, case pl.plan when 'pro' then 500 else 30 end) as answered,
           c.count > case pl.plan when 'pro' then 500 else 30 end as over
    from public.chat_usage c join plan pl on pl.id = c.user_id
  ),
  guides as (select (created_at at time zone 'utc')::date as day, user_id from public.tasks),
  activity as (select day, user_id from chats union select day, user_id from guides union select day, user_id from public.own_key_usage)
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
      'users', count(*),
      'confirmed', count(*) filter (where u.email_confirmed_at is not null),
      'pro', count(*) filter (where pl.plan = 'pro'),
      'free', count(*) filter (where pl.plan = 'free'))
      from auth.users u join plan pl on pl.id = u.id),
    'daily', (select jsonb_agg(jsonb_build_object(
      'day', d.day,
      'signups', (select count(*) from auth.users u where (u.created_at at time zone 'utc')::date = d.day),
      'active', (select count(distinct a.user_id) from activity a where a.day = d.day),
      'messages', (select coalesce(sum(c.answered), 0) from chats c where c.day = d.day),
      'guides', (select count(*) from guides g where g.day = d.day),
      'chat_limit_hit', (select count(*) from chats c where c.day = d.day and c.over),
      'guide_limit_hit', (select count(*) from (select g.user_id from guides g join plan pl on pl.id = g.user_id where g.day = d.day
                            group by g.user_id, pl.plan having count(*) >= case pl.plan when 'pro' then 200 else 5 end) x),
      'own_key', (select count(*) from public.own_key_usage o where o.day = d.day),
      'errors', (select count(*) from public.app_errors e where (e.created_at at time zone 'utc')::date = d.day)
    ) order by d.day) from days d),
    'recent_users', (select coalesce(jsonb_agg(r order by r.joined desc), '[]') from (
      select u.email, pl.plan, u.created_at as joined, u.last_sign_in_at as last_sign_in, u.email_confirmed_at is not null as confirmed,
             (select max(a.day) from activity a where a.user_id = u.id) as last_active
      from auth.users u join plan pl on pl.id = u.id order by u.created_at desc limit 50) r),
    'recent_errors', (select coalesce(jsonb_agg(e order by e.created_at desc), '[]') from (
      select created_at, version, os, kind, message from public.app_errors order by created_at desc limit 30) e)
  );
$$;

revoke all on function public.note_own_key(uuid), public.admin_check_pin(uuid, text), public.admin_set_pin(uuid, text), public.admin_stats(int)
  from public, anon, authenticated;
grant execute on function public.note_own_key(uuid), public.admin_check_pin(uuid, text), public.admin_set_pin(uuid, text), public.admin_stats(int)
  to service_role;
