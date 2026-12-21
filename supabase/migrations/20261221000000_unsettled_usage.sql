-- A call whose server worker was stopped never records its real cost: its whole reservation (43% of Free's 4 hours for
-- one chat message) stayed counted until the weekly reset. After 10 minutes, longer than a worker can live, it now
-- counts as a quarter: near what such a call costs, and still not free, so stopping calls on purpose gains nothing.

alter table public.ai_usage add column settled boolean not null default true; -- calls made before this stay as they are
alter table public.ai_usage alter column settled set default false;

create or replace function public.settle_usage(p_id bigint, p_cost bigint, p_tokens bigint, p_failed boolean default false) returns void
language sql set search_path = '' as $$
  update public.ai_usage set cost = greatest(p_cost, 0), tokens = greatest(p_tokens, 0), question = question and not coalesce(p_failed, false), settled = true
  where id = p_id;
$$;

-- As before, except for the update after the lock.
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
  update public.ai_usage set cost = cost / 4, question = false, settled = true
    where user_id = p_user and not settled and at < now() - interval '10 minutes' and at > now() - interval '8 days';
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
