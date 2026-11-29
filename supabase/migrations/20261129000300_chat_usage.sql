-- Chat messages per user per day: 30 for free, 500 for pro (a cost safety cap).
create table public.chat_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count int not null default 0,
  primary key (user_id, day)
);
alter table public.chat_usage enable row level security; -- no policies: only the server touches it

-- Counts one chat message. False once today's limit is reached (the over-limit message isn't answered).
create function public.use_chat(p_user uuid) returns boolean
language plpgsql set search_path = '' as $$
declare
  v_limit int;
  v_count int;
begin
  v_limit := case coalesce((select plan from public.profiles where id = p_user), 'free') when 'pro' then 500 else 30 end;
  insert into public.chat_usage (user_id, day, count) values (p_user, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set count = public.chat_usage.count + 1
  returning count into v_count;
  return v_count <= v_limit;
end $$;

revoke execute on function public.use_chat(uuid) from public, anon, authenticated;
grant execute on function public.use_chat(uuid) to service_role;
