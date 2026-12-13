-- Settings → Usage also says when the week's use starts to come back (next_at: its oldest use turns 7 days old), not only
-- once the limit is reached: people thought the week never resets. The rest of my_usage is unchanged.
create or replace function public.my_usage() returns jsonb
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
      'limit', lim.week_cost, 'free_at', public.usage_free_at(me.id, interval '7 days', lim.week_cost),
      'next_at', (select min(at) + interval '7 days' from public.ai_usage where user_id = me.id and cost > 0 and at > now() - interval '7 days')),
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
