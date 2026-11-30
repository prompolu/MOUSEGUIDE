-- 1. The daily AI allowance is counted in tokens (what the AI reports for each answer), shared by chat and live
--    guides: free 300,000 a day, Pro 5,000,000. Message and task counts stay, but only for the owner dashboard.
-- 2. Profiles: display name, avatar (photo, or color + emoji) and an "about me" the AI knows.

create table public.token_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  kind text not null check (kind in ('chat', 'guide')),
  tokens bigint not null default 0,
  primary key (user_id, day, kind)
);
alter table public.token_usage enable row level security;

create function public.token_budget(p_user uuid) returns bigint
language sql stable set search_path = '' as $$
  select case coalesce((select plan from public.profiles where id = p_user), 'free') when 'pro' then 5000000 else 300000 end::bigint;
$$;

create function public.tokens_left(p_user uuid) returns bigint
language sql stable set search_path = '' as $$
  select public.token_budget(p_user) - coalesce((select sum(tokens) from public.token_usage
    where user_id = p_user and day = (now() at time zone 'utc')::date), 0);
$$;

-- shortcut: checked before and added after each answer, so parallel requests can overshoot by one answer each;
-- reserve tokens up front if that ever matters.
create function public.add_tokens(p_user uuid, p_kind text, p_tokens int) returns void
language sql set search_path = '' as $$
  insert into public.token_usage (user_id, kind, tokens) values (p_user, p_kind, least(greatest(p_tokens, 0), 2000000))
  on conflict (user_id, day, kind) do update set tokens = public.token_usage.tokens + excluded.tokens;
$$;

-- Chat: still counted for the owner dashboard; allowed while today's token allowance lasts.
create or replace function public.use_chat(p_user uuid) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.chat_usage (user_id, day, count) values (p_user, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set count = public.chat_usage.count + 1;
  return public.tokens_left(p_user) > 0;
end $$;

-- Live guide: a new task while today's token allowance lasts (the 40-step / 1-hour cap per task stays).
create or replace function public.start_task(p_user uuid) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  if public.tokens_left(p_user) <= 0 then return null; end if;
  insert into public.tasks (user_id) values (p_user) returning id into v_id;
  return v_id;
end $$;

-- What the signed-in user sees in Settings: their own usage only.
create function public.my_usage() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'budget', public.token_budget(auth.uid()),
    'today', coalesce((select jsonb_object_agg(kind, tokens) from public.token_usage where user_id = auth.uid() and day = (now() at time zone 'utc')::date), '{}'),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day,
        'chat', coalesce((select tokens from public.token_usage t where t.user_id = auth.uid() and t.day = d.day and kind = 'chat'), 0),
        'guide', coalesce((select tokens from public.token_usage t where t.user_id = auth.uid() and t.day = d.day and kind = 'guide'), 0)) order by d.day)
      from (select generate_series((now() at time zone 'utc')::date - 29, (now() at time zone 'utc')::date, interval '1 day')::date as day) d), '[]'),
    'resets_at', ((now() at time zone 'utc')::date + 1)::timestamp at time zone 'utc'
  ) where auth.uid() is not null;
$$;

-- Profiles
alter table public.profiles
  add column display_name text check (char_length(display_name) <= 50),
  add column avatar_color text check (avatar_color ~ '^#[0-9a-f]{6}$'),
  add column avatar_emoji text check (char_length(avatar_emoji) <= 8),
  add column about text check (char_length(about) <= 1000),
  add column has_photo boolean not null default false;

-- The only way users change their profile: these five fields, validated, never the plan.
create function public.update_my_profile(p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return false; end if;
  insert into public.profiles (id) values (auth.uid()) on conflict do nothing;
  update public.profiles set
    display_name = case when p ? 'display_name' then nullif(btrim(p->>'display_name'), '') else display_name end,
    avatar_color = case when p ? 'avatar_color' then nullif(p->>'avatar_color', '') else avatar_color end,
    avatar_emoji = case when p ? 'avatar_emoji' then nullif(btrim(p->>'avatar_emoji'), '') else avatar_emoji end,
    about = case when p ? 'about' then nullif(btrim(p->>'about'), '') else about end,
    has_photo = case when p ? 'has_photo' then (p->>'has_photo')::boolean else has_photo end
  where id = auth.uid();
  return true;
exception when check_violation or invalid_text_representation then
  return false;
end $$;

revoke all on function public.token_budget(uuid), public.tokens_left(uuid), public.add_tokens(uuid, text, int) from public, anon, authenticated;
grant execute on function public.token_budget(uuid), public.tokens_left(uuid), public.add_tokens(uuid, text, int) to service_role;
revoke all on function public.my_usage(), public.update_my_profile(jsonb) from public, anon;
grant execute on function public.my_usage(), public.update_my_profile(jsonb) to authenticated;
