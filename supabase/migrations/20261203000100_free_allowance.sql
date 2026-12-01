-- The free daily allowance is 20,000 tokens (was 300,000), the owner's choice on 1 December 2026. Pro stays at
-- 5,000,000. It still resets at midnight UTC.
create or replace function public.token_budget(p_user uuid) returns bigint
language sql stable set search_path = '' as $$
  select case coalesce((select plan from public.profiles where id = p_user), 'free') when 'pro' then 5000000 else 20000 end::bigint;
$$;

-- The owner dashboard's "used up the allowance" count now reads the same function, so the two can't disagree.
do $$
declare def text := pg_get_functiondef('public.admin_stats(integer)'::regprocedure);
begin
  if position('case pl.plan when ''pro'' then 5000000 else 300000 end' in def) = 0 then
    raise exception 'admin_stats no longer has the old allowance; update this migration';
  end if;
  execute replace(def, 'case pl.plan when ''pro'' then 5000000 else 300000 end', 'public.token_budget(s.user_id)');
end $$;
