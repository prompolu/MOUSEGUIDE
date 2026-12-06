-- Plans: Free (20 questions a day), Pro ($18 a month) and Max ($70 a month). Each has a 4-hour limit and a weekly limit, both rolling,
-- counted in what the AI really costs (millionths of a dollar, "µ$"), so every kind of use and every model is counted
-- the same way. Sized so even a subscriber who uses everything, every week, leaves at least a 60% margin after
-- Stripe's fees (see README, Plans and limits). On Free they are only a safety cap: its limit is 20 questions a UTC
-- day, a chat message or a new live guide each. Replaces the daily token allowance.
--
-- Can't be fooled:
-- * Each AI call first reserves its worst-case cost under a per-user lock, so parallel requests see each other.
-- * The weekly limit counts that reservation up front: the week can never end more than 10% over its limit, and
--   the limits are sized for that. The 4-hour limit stops new calls once it is reached (the week bounds the cost).
-- * Rolling windows: there is no reset moment to burst across. Free's questions are counted under the same lock.
-- * Only the server (service role) can reserve, record or read usage; users only see their own totals.

alter table public.profiles drop constraint profiles_plan_check;
alter table public.profiles add constraint profiles_plan_check check (plan in ('free', 'pro', 'max'));

create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('chat', 'guide')),
  cost bigint not null check (cost >= 0),  -- µ$: the reservation until the call ends, then what it really cost
  tokens bigint not null default 0 check (tokens >= 0),
  question boolean not null default false  -- starts a question (a chat message, a new live guide): Free counts them
);
create index ai_usage_user_at on public.ai_usage (user_id, at);
alter table public.ai_usage enable row level security; -- no policies: only the server touches it

-- Days on which someone was refused for being over a limit (owner dashboard).
create table public.limit_hits (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  primary key (user_id, day)
);
alter table public.limit_hits enable row level security;

-- Keep the 30-day usage chart: earlier days move over with their tokens (their cost wasn't recorded).
insert into public.ai_usage (user_id, at, kind, cost, tokens)
  select user_id, (day + time '12:00') at time zone 'utc', kind, 0, tokens from public.token_usage where tokens > 0;

-- µ$ per rolling 4 hours and per rolling 7 days, and questions per UTC day (null: not counted).
create function public.plan_limits(p_plan text, out window_cost bigint, out week_cost bigint, out questions int)
language sql immutable set search_path = '' as $$
  select case p_plan when 'max' then 2480000 when 'pro' then 620000 else 100000 end::bigint,
         case p_plan when 'max' then 4960000 when 'pro' then 1230000 else 500000 end::bigint,
         case when p_plan in ('pro', 'max') then null else 20 end;
$$;

-- Questions started since midnight UTC (refunded ones don't count).
create function public.questions_today(p_user uuid) returns int
language sql stable set search_path = '' as $$
  select count(*)::int from public.ai_usage
  where user_id = p_user and question and at >= ((now() at time zone 'utc')::date)::timestamp at time zone 'utc';
$$;

-- Reserves one AI call. Returns the usage row's id (> 0), or why not: -1 the 4-hour limit is reached, -2 the weekly
-- limit is, -3 this call could cost more than the week has left (a shorter conversation would fit), -4 the day's
-- questions are used up. p_question: the call starts a question; a chat one is also counted for the owner dashboard.
create function public.reserve_usage(p_user uuid, p_kind text, p_estimate bigint, p_question boolean default false)
returns bigint language plpgsql set search_path = '' as $$
declare
  l record;
  v_window bigint;
  v_week bigint;
  v_id bigint;
  v_why int;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text)); -- parallel requests reserve one at a time
  select * into l from public.plan_limits(coalesce((select plan from public.profiles where id = p_user), 'free'));
  select coalesce(sum(cost) filter (where at > now() - interval '4 hours'), 0), coalesce(sum(cost), 0)
    into v_window, v_week from public.ai_usage where user_id = p_user and at > now() - interval '7 days';
  v_why := case
    when v_window >= l.window_cost then -1
    when v_week >= l.week_cost then -2
    when v_week + greatest(p_estimate, 0) > l.week_cost + l.week_cost / 10 then -3
    when p_question and l.questions is not null and public.questions_today(p_user) >= l.questions then -4
  end;
  if v_why is not null then
    insert into public.limit_hits (user_id) values (p_user) on conflict do nothing;
    return v_why;
  end if;
  insert into public.ai_usage (user_id, kind, cost, question) values (p_user, p_kind, greatest(p_estimate, 0), coalesce(p_question, false))
    returning id into v_id;
  if p_question and p_kind = 'chat' then
    insert into public.chat_usage (user_id, day, count) values (p_user, (now() at time zone 'utc')::date, 1)
    on conflict (user_id, day) do update set count = public.chat_usage.count + 1;
  end if;
  return v_id;
end $$;

-- What the call really cost (0 if the AI never answered). Recorded as is, even above the reservation. A call that
-- failed on our side (p_failed) gives its question back.
create function public.settle_usage(p_id bigint, p_cost bigint, p_tokens bigint, p_failed boolean default false) returns void
language sql set search_path = '' as $$
  update public.ai_usage set cost = greatest(p_cost, 0), tokens = greatest(p_tokens, 0), question = question and not coalesce(p_failed, false)
  where id = p_id;
$$;

-- Live guides: a task is only bookkeeping now (40 steps, 1 hour); each step reserves against the limits itself.
create or replace function public.start_task(p_user uuid) returns uuid
language sql set search_path = '' as $$
  insert into public.tasks (user_id) values (p_user) returning id;
$$;

drop function public.use_chat(uuid);
drop function public.tokens_left(uuid);
drop function public.add_tokens(uuid, text, int);
drop function public.my_usage();

-- When a window's use drops back under its limit (null if it is under already).
create function public.usage_free_at(p_user uuid, p_window interval, p_limit bigint) returns timestamptz
language sql stable set search_path = '' as $$
  select min(r.at) + p_window from (
    select at, sum(cost) over () - sum(cost) over (order by at, id) as left_after
    from public.ai_usage where user_id = p_user and at > now() - p_window
  ) r where r.left_after < p_limit
    and (select coalesce(sum(cost), 0) from public.ai_usage where user_id = p_user and at > now() - p_window) >= p_limit;
$$;

-- What the signed-in user sees in Settings: their plan, both windows, today's questions (Free), and 30 days of tokens.
create function public.my_usage() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() as id, coalesce((select plan from public.profiles where id = auth.uid()), 'free') as plan),
  lim as (select l.* from me, public.plan_limits(me.plan) l)
  select jsonb_build_object(
    'plan', me.plan,
    'window', jsonb_build_object(
      'used', (select coalesce(sum(cost), 0) from public.ai_usage where user_id = me.id and at > now() - interval '4 hours'),
      'limit', lim.window_cost, 'free_at', public.usage_free_at(me.id, interval '4 hours', lim.window_cost)),
    'week', jsonb_build_object(
      'used', (select coalesce(sum(cost), 0) from public.ai_usage where user_id = me.id and at > now() - interval '7 days'),
      'limit', lim.week_cost, 'free_at', public.usage_free_at(me.id, interval '7 days', lim.week_cost)),
    'questions', case when lim.questions is not null then jsonb_build_object(
      'used', public.questions_today(me.id), 'limit', lim.questions,
      'free_at', case when public.questions_today(me.id) >= lim.questions then ((now() at time zone 'utc')::date + 1)::timestamp at time zone 'utc' end) end,
    'days', (select jsonb_agg(jsonb_build_object('day', d.day,
        'chat', (select coalesce(sum(tokens), 0) from public.ai_usage u where u.user_id = me.id and kind = 'chat' and (u.at at time zone 'utc')::date = d.day),
        'guide', (select coalesce(sum(tokens), 0) from public.ai_usage u where u.user_id = me.id and kind = 'guide' and (u.at at time zone 'utc')::date = d.day)) order by d.day)
      from (select generate_series((now() at time zone 'utc')::date - 29, (now() at time zone 'utc')::date, interval '1 day')::date as day) d),
    -- For app versions before the plans (0.9.x), whose Settings read a daily token allowance: today's tokens.
    'today', jsonb_build_object(
      'chat', (select coalesce(sum(tokens), 0) from public.ai_usage where user_id = me.id and kind = 'chat' and at >= ((now() at time zone 'utc')::date)::timestamp at time zone 'utc'),
      'guide', (select coalesce(sum(tokens), 0) from public.ai_usage where user_id = me.id and kind = 'guide' and at >= ((now() at time zone 'utc')::date)::timestamp at time zone 'utc')),
    'budget', 1000000,
    'resets_at', ((now() at time zone 'utc')::date + 1)::timestamp at time zone 'utc'
  ) from me, lim where me.id is not null;
$$;

drop table public.token_usage;
drop function public.token_budget(uuid);

-- Owner dashboard: Max users, AI cost per day (in dollars), and refusals for being over a limit.
create or replace function public.admin_stats(p_days int default 30) returns jsonb
language sql stable security definer set search_path = '' as $$
  with days as (
    select d::date as day from generate_series((now() at time zone 'utc')::date - (least(greatest(p_days, 1), 365) - 1), (now() at time zone 'utc')::date, interval '1 day') d
  ),
  plan as (select u.id, coalesce(p.plan, 'free') as plan from auth.users u left join public.profiles p on p.id = u.id),
  chats as (select c.day, c.user_id, c.count from public.chat_usage c),
  guides as (select (created_at at time zone 'utc')::date as day, user_id from public.tasks),
  spent as (select (a.at at time zone 'utc')::date as day, sum(a.tokens) as tokens, sum(a.cost) as cost from public.ai_usage a group by 1),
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

revoke all on function public.plan_limits(text), public.reserve_usage(uuid, text, bigint, boolean), public.settle_usage(bigint, bigint, bigint, boolean),
  public.usage_free_at(uuid, interval, bigint), public.questions_today(uuid), public.start_task(uuid) from public, anon, authenticated;
grant execute on function public.reserve_usage(uuid, text, bigint, boolean), public.settle_usage(bigint, bigint, bigint, boolean), public.start_task(uuid) to service_role;
revoke all on function public.my_usage() from public, anon;
grant execute on function public.my_usage() to authenticated;
