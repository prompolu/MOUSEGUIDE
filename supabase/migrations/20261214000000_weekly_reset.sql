-- The weekly limit starts again for everyone on Sunday at 09:00 UTC, instead of rolling over the last 7 days. The 4-hour
-- limit still rolls, so nobody can spend two weeks' worth around the reset: what was used just before it still counts there.

-- When the week that p_at falls in began. (date_trunc's weeks start on Monday at 00:00: 6 days and 9 hours earlier.)
create function public.week_start(p_at timestamptz default now()) returns timestamptz
language sql stable set search_path = '' as $$
  select (date_trunc('week', p_at at time zone 'utc' - interval '6 days 9 hours') + interval '6 days 9 hours') at time zone 'utc';
$$;
revoke all on function public.week_start(timestamptz) from public, anon, authenticated;
grant execute on function public.week_start(timestamptz) to service_role;

-- As before, except that the week counts from week_start().
create or replace function public.reserve_usage(p_user uuid, p_kind text, p_estimate bigint, p_question boolean default false)
returns bigint language plpgsql set search_path = '' as $$
declare
  l record;
  v_window bigint;
  v_week bigint;
  v_start timestamptz := public.week_start();
  v_id bigint;
  v_why int;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text)); -- parallel requests reserve one at a time
  select * into l from public.plan_limits(coalesce((select plan from public.profiles where id = p_user), 'free'));
  select coalesce(sum(cost) filter (where at > now() - interval '4 hours'), 0), coalesce(sum(cost) filter (where at >= v_start), 0)
    into v_window, v_week from public.ai_usage where user_id = p_user and at > least(v_start - interval '1 microsecond', now() - interval '4 hours');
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

-- As before, except for the week: next_at is the next reset, free_at too once the limit is reached.
create or replace function public.my_usage() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() as id, coalesce((select plan from public.profiles where id = auth.uid()), 'free') as plan),
  lim as (select l.* from me, public.plan_limits(me.plan) l),
  wk as (select public.week_start() as start)
  select jsonb_build_object(
    'plan', me.plan,
    'window', jsonb_build_object(
      'used', (select coalesce(sum(cost), 0) from public.ai_usage where user_id = me.id and at > now() - interval '4 hours'),
      'limit', lim.window_cost, 'free_at', public.usage_free_at(me.id, interval '4 hours', lim.window_cost)),
    'week', jsonb_build_object(
      'used', (select coalesce(sum(cost), 0) from public.ai_usage where user_id = me.id and at >= wk.start),
      'limit', lim.week_cost, 'next_at', wk.start + interval '7 days',
      'free_at', case when (select coalesce(sum(cost), 0) from public.ai_usage where user_id = me.id and at >= wk.start) >= lim.week_cost then wk.start + interval '7 days' end),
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
  ) from me, lim, wk where me.id is not null;
$$;
