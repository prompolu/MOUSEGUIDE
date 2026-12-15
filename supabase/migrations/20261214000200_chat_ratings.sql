-- "How is Lemai doing?" in each chat: a like or a dislike, with an optional reason. One per chat (rating it again changes
-- it), at most 50 chats a day per account. Nothing from the conversation is kept, only its random id.
create table public.chat_ratings (
  user_id uuid not null references auth.users on delete cascade,
  chat_id uuid not null,
  liked boolean not null,
  reason text check (reason in ('wrong', 'unclear', 'slow')),
  at timestamptz not null default now(),
  primary key (user_id, chat_id),
  check (not liked or reason is null)
);
create index chat_ratings_at on public.chat_ratings (at);
alter table public.chat_ratings enable row level security; -- no policies: only the functions below use it
revoke all on public.chat_ratings from anon, authenticated;

create function public.rate_chat(p_chat uuid, p_liked boolean, p_reason text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'auth'; end if;
  perform pg_advisory_xact_lock(hashtext('rate-chat:' || me::text)); -- parallel calls count one at a time
  if not exists (select 1 from public.chat_ratings where user_id = me and chat_id = p_chat)
    and (select count(*) from public.chat_ratings where user_id = me and at > now() - interval '1 day') >= 50 then return false; end if;
  insert into public.chat_ratings (user_id, chat_id, liked, reason) values (me, p_chat, p_liked, p_reason)
  on conflict (user_id, chat_id) do update set liked = excluded.liked, reason = excluded.reason;
  return true;
end $$;
revoke execute on function public.rate_chat(uuid, boolean, text) from public, anon;
grant execute on function public.rate_chat(uuid, boolean, text) to authenticated;

-- Owner dashboard: the same as before, plus likes and dislikes per day and the reasons.
create or replace function public.admin_stats(p_days int default 30) returns jsonb
language sql stable security definer set search_path = '' as $$
  with days as (
    select d::date as day from generate_series((now() at time zone 'utc')::date - (least(greatest(p_days, 1), 365) - 1), (now() at time zone 'utc')::date, interval '1 day') d
  ),
  plan as (select u.id, coalesce(p.plan, 'free') as plan from auth.users u left join public.profiles p on p.id = u.id),
  chats as (select c.day, c.user_id, c.count from public.chat_usage c),
  guides as (select (created_at at time zone 'utc')::date as day, user_id from public.tasks),
  spent as (select (a.at at time zone 'utc')::date as day, sum(a.tokens) as tokens, sum(a.cost) as cost from public.ai_usage a
    where a.at >= (select min(day) from days)::timestamp at time zone 'utc' group by 1),
  rated as (select (at at time zone 'utc')::date as day, liked, reason from public.chat_ratings
    where at >= (select min(day) from days)::timestamp at time zone 'utc'),
  activity as (select day, user_id from chats union select day, user_id from guides union select day, user_id from public.own_key_usage)
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
      'users', count(*),
      'confirmed', count(*) filter (where u.email_confirmed_at is not null),
      'pro', count(*) filter (where pl.plan = 'pro'),
      'max', count(*) filter (where pl.plan = 'max'),
      'free', count(*) filter (where pl.plan = 'free'))
      from auth.users u join plan pl on pl.id = u.id),
    'daily', (select jsonb_agg(jsonb_build_object(
      'day', d.day,
      'signups', (select count(*) from auth.users u where (u.created_at at time zone 'utc')::date = d.day),
      'active', (select count(distinct a.user_id) from activity a where a.day = d.day),
      'messages', (select coalesce(sum(c.count), 0) from chats c where c.day = d.day),
      'guides', (select count(*) from guides g where g.day = d.day),
      'tokens', (select coalesce(sum(s.tokens), 0) from spent s where s.day = d.day),
      'cost', (select coalesce(sum(s.cost), 0) from spent s where s.day = d.day) / 1000000.0,
      'limit_hit', (select count(*) from public.limit_hits h where h.day = d.day),
      'own_key', (select count(*) from public.own_key_usage o where o.day = d.day),
      'errors', (select count(*) from public.app_errors e where (e.created_at at time zone 'utc')::date = d.day),
      'likes', (select count(*) from rated r where r.day = d.day and r.liked),
      'dislikes', (select count(*) from rated r where r.day = d.day and not r.liked)
    ) order by d.day) from days d),
    'dislike_reasons', (select jsonb_build_object(
      'wrong', count(*) filter (where reason = 'wrong'),
      'unclear', count(*) filter (where reason = 'unclear'),
      'slow', count(*) filter (where reason = 'slow')) from rated),
    'recent_users', (select coalesce(jsonb_agg(r order by r.joined desc), '[]') from (
      select u.email, pl.plan, u.created_at as joined, u.last_sign_in_at as last_sign_in, u.email_confirmed_at is not null as confirmed,
             (select max(a.day) from activity a where a.user_id = u.id) as last_active
      from auth.users u join plan pl on pl.id = u.id order by u.created_at desc limit 50) r),
    'recent_errors', (select coalesce(jsonb_agg(e order by e.created_at desc), '[]') from (
      select created_at, version, os, kind, message from public.app_errors order by created_at desc limit 30) e)
  );
$$;
