-- Plus ($6.90 a month, about 70 DH): 75 questions a day, between Free and Pro, without Coding. 75 live guides a day would
-- cost more than the price, so the weekly limit is what bounds it: at most $0.90 + 10% a week, $4.38 a month, against
-- $6.40 left after Stripe's fee (see README, Plans and limits).
alter table public.profiles drop constraint profiles_plan_check;
alter table public.profiles add constraint profiles_plan_check check (plan in ('free', 'plus', 'pro', 'max'));

create or replace function public.plan_limits(p_plan text, out window_cost bigint, out week_cost bigint, out questions int)
language sql immutable set search_path = '' as $$
  select case p_plan when 'max' then 2480000 when 'pro' then 620000 when 'plus' then 450000 else 100000 end::bigint,
         case p_plan when 'max' then 4960000 when 'pro' then 1230000 when 'plus' then 900000 else 500000 end::bigint,
         case when p_plan in ('pro', 'max') then null when p_plan = 'plus' then 75 else 20 end;
$$;
