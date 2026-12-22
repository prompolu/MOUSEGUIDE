-- One row per AI call was kept for ever: the usage screen read all of a person's history 60 times over, and the table only
-- grew. Calls older than 10 days (the weekly limit looks back 7) now become one total per person, day and kind, added up
-- when that person next asks something. What people and the owner's dashboard see stays the same.

create table public.usage_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('chat', 'guide')),
  tokens bigint not null,
  cost bigint not null,
  primary key (user_id, day, kind)
);
alter table public.usage_days enable row level security; -- no policies: people see theirs through my_usage()
revoke all on public.usage_days from public, anon, authenticated;

-- Called under reserve_usage's lock, so two requests can't count the same calls twice.
create function public.sum_old_usage(p_user uuid) returns void
language sql set search_path = '' as $$
  with gone as (
    delete from public.ai_usage where user_id = p_user and at < ((now() at time zone 'utc')::date - 10)::timestamp at time zone 'utc'
    returning (at at time zone 'utc')::date as day, kind, tokens, cost
  )
  insert into public.usage_days as d (user_id, day, kind, tokens, cost)
  select p_user, day, kind, sum(tokens), sum(cost) from gone group by day, kind
  on conflict (user_id, day, kind) do update set tokens = d.tokens + excluded.tokens, cost = d.cost + excluded.cost;
$$;
revoke all on function public.sum_old_usage(uuid) from public, anon, authenticated;
grant execute on function public.sum_old_usage(uuid) to service_role;

-- The three functions as they are, except for the parts below. Each must be found exactly once, or nothing is changed. In this order: past, then its readers.
do $do$
declare
  c record;
  def text;
begin
  for c in select * from (values
    ('public.reserve_usage(uuid, text, bigint, boolean)',
     $a$ -- parallel requests reserve one at a time$a$,
     $b$ -- parallel requests reserve one at a time
  perform public.sum_old_usage(p_user);$b$),
    ('public.my_usage()',
     $a$wk as (select public.week_start() as start)$a$,
     $b$wk as (select public.week_start() as start),
  past as materialized (
    select (u.at at time zone 'utc')::date as day, u.kind, sum(u.tokens) as tokens from public.ai_usage u
      where u.user_id = (select id from me) and u.at >= ((now() at time zone 'utc')::date - 29)::timestamp at time zone 'utc' group by 1, 2
    union all
    select s.day, s.kind, s.tokens from public.usage_days s where s.user_id = (select id from me) and s.day >= (now() at time zone 'utc')::date - 29
  )$b$),
    ('public.my_usage()',
     $a$'chat', (select coalesce(sum(tokens), 0) from public.ai_usage u where u.user_id = me.id and kind = 'chat' and (u.at at time zone 'utc')::date = d.day),$a$,
     $b$'chat', (select coalesce(sum(tokens), 0) from past where kind = 'chat' and past.day = d.day),$b$),
    ('public.my_usage()',
     $a$'guide', (select coalesce(sum(tokens), 0) from public.ai_usage u where u.user_id = me.id and kind = 'guide' and (u.at at time zone 'utc')::date = d.day))$a$,
     $b$'guide', (select coalesce(sum(tokens), 0) from past where kind = 'guide' and past.day = d.day))$b$),
    ('public.admin_stats(integer)',
     $a$spent as (select (a.at at time zone 'utc')::date as day, sum(a.tokens) as tokens, sum(a.cost) as cost from public.ai_usage a
    where a.at >= (select min(day) from days)::timestamp at time zone 'utc' group by 1),$a$,
     $b$spent as (select x.day, sum(x.tokens) as tokens, sum(x.cost) as cost from (
    select (a.at at time zone 'utc')::date as day, a.tokens, a.cost from public.ai_usage a
      where a.at >= (select min(day) from days)::timestamp at time zone 'utc'
    union all select s.day, s.tokens, s.cost from public.usage_days s where s.day >= (select min(day) from days)) x group by 1),$b$)
  ) as t (fn, was, becomes) loop
    def := pg_get_functiondef(c.fn::regprocedure);
    if (length(def) - length(replace(def, c.was, ''))) <> length(c.was) then raise exception 'not found once in %', c.fn; end if;
    execute replace(def, c.was, c.becomes);
  end loop;
end $do$;
