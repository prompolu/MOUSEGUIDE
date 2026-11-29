-- MouseGuide: plans, guided tasks and the free daily limit.
-- Only the `guide` edge function (service role) writes here; users can read their own plan.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro'))
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  steps int not null default 0
);
create index tasks_user_created on public.tasks (user_id, created_at);

alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
create policy "read own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);

-- Starts a task if the user is under today's limit: 5 for free, 200 for pro (a cost safety cap). Returns the task id, or null.
create function public.start_task(p_user uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_limit int;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text)); -- two parallel requests can't both take the last slot
  v_limit := case coalesce((select plan from public.profiles where id = p_user), 'free') when 'pro' then 200 else 5 end;
  if (select count(*) from public.tasks
      where user_id = p_user and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') >= v_limit then
    return null;
  end if;
  insert into public.tasks (user_id) values (p_user) returning id into v_id;
  return v_id;
end $$;

-- Counts one more step of a task. False once the task has 40 steps, is over an hour old, or isn't the user's.
create function public.step_task(p_task uuid, p_user uuid) returns boolean
language sql set search_path = '' as $$
  with updated as (
    update public.tasks set steps = steps + 1
    where id = p_task and user_id = p_user and steps < 40 and created_at > now() - interval '1 hour'
    returning 1
  )
  select exists (select 1 from updated);
$$;

-- Supabase exposes public functions to signed-in users by default; these take a user id, so only the server may call them.
revoke execute on function public.start_task(uuid) from public, anon, authenticated;
revoke execute on function public.step_task(uuid, uuid) from public, anon, authenticated;
