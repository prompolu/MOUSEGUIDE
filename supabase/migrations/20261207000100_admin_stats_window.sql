-- Owner dashboard: AI cost is added up only over the days shown, not over all usage ever recorded (one row per AI
-- call, kept for the charts), so the dashboard doesn't slow down as usage grows. Otherwise the same as in the plans migration.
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
