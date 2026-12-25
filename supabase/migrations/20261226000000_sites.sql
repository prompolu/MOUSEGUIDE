-- Free one-page sites. One per account, drawn from checked data (supabase/functions/_shared/site.ts), shown to everyone
-- at the sites' own address. Lemai's name stays at the bottom until it is paid for or three friends have joined.
-- Server-only tables: people reach them only through the functions below and the `sites` server function.

create table public.sites (
  user_id uuid primary key references auth.users (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9](-?[a-z0-9]){2,31}$'),
  site jsonb not null,
  extra jsonb not null,
  state text not null default 'live' check (state in ('live', 'waiting', 'hidden')), -- waiting: Lemai's owner looks first
  no_line text check (no_line in ('friends', 'paid')), -- set once and kept: "for life" doesn't end when a friend leaves
  came_from text, -- the site whose bottom line led here: how many sites each site brings
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.sites enable row level security;

-- Accounts whose site Lemai's owner has hidden. Kept when the site is deleted, or a new one would simply go online again.
create table public.site_blocks (user_id uuid primary key references auth.users (id) on delete cascade);
alter table public.site_blocks enable row level security;

create table public.site_days (
  user_id uuid not null references public.sites (user_id) on delete cascade,
  day date not null default current_date,
  n int not null default 0,
  primary key (user_id, day)
);
alter table public.site_days enable row level security;

create table public.site_friends (
  friend uuid primary key references auth.users (id) on delete cascade, -- each person counts once, for one site
  owner uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (friend <> owner)
);
create index site_friends_owner on public.site_friends (owner);
alter table public.site_friends enable row level security;

create table public.site_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.sites (user_id) on delete cascade,
  created_at timestamptz not null default now()
);
create index site_reports_user on public.site_reports (user_id);
alter table public.site_reports enable row level security;

-- How many times someone asked the AI for a site today. who: a user's id, or a hash of an address that changes every day.
create table public.site_makes (
  day date not null default current_date,
  who text not null,
  n int not null default 0,
  primary key (day, who)
);
alter table public.site_makes enable row level security;

revoke all on public.sites, public.site_blocks, public.site_days, public.site_friends, public.site_reports, public.site_makes from anon, authenticated;

-- Counts one try. False when this person, or everyone together, has used up the day.
create function public.site_try(p_who text, p_max int, p_all int) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare v int;
begin
  delete from public.site_makes where day < current_date;
  if (select coalesce(sum(n), 0) from public.site_makes) >= p_all then return false; end if;
  insert into public.site_makes as m (who, n) values (p_who, 1)
  on conflict (day, who) do update set n = m.n + 1 where m.n < p_max returning n into v;
  return v is not null;
end $$;

-- Puts a site online or changes it (p_site null: only what surrounds the text), and returns its address and state. The
-- address never changes after the first time. The first p_first sites wait for a person to look at them.
create function public.site_save(p_user uuid, p_slug text, p_site jsonb, p_extra jsonb, p_state text, p_from text, p_first int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s text := nullif(p_slug, ''); r public.sites; i int := 1;
begin
  update public.sites set site = coalesce(p_site, site), extra = p_extra, updated_at = now(),
    state = case when state = 'live' then p_state else state end -- a hidden or waiting site can't free itself with an edit
  where user_id = p_user returning * into r;
  if not found then
    loop
      begin
        insert into public.sites (user_id, slug, site, extra, state, came_from, no_line)
        values (p_user, coalesce(s, 'site-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)), p_site, p_extra, case when exists (select 1 from public.site_blocks b where b.user_id = p_user) then 'hidden'
            when (select count(*) from public.sites) < p_first then 'waiting' else p_state end,
          (select x.slug from public.sites x where x.slug = p_from),
          case when (select count(*) from public.site_friends f where f.owner = p_user) >= 3 then 'friends' end)
        returning * into r;
        exit;
      exception when unique_violation then
        if exists (select 1 from public.sites where user_id = p_user) then raise; end if; -- two tabs at once
        i := i + 1;
        s := case when i < 6 then nullif(p_slug, '') || '-' || i end;
      end;
    end loop;
  end if;
  return jsonb_build_object('slug', r.slug, 'state', r.state);
end $$;

-- What a visitor sees. Nothing about the owner's account.
create function public.site_page(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('site', site, 'extra', extra, 'line', no_line is null) from public.sites where slug = p_slug and state = 'live';
$$;

-- shortcut: the count can be pushed up by a script, as it needs no account; only its owner sees it, so nothing depends on it yet.
create function public.site_seen(p_slug text) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.site_days as d (user_id, n) select user_id, 1 from public.sites where slug = p_slug and state = 'live'
  on conflict (user_id, day) do update set n = d.n + 1;
$$;

-- A report never hides a site by itself (a rival could then take it down): it goes to the owner's dashboard. At most 50 kept.
create function public.site_report(p_slug text) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.site_reports (user_id) select s.user_id from public.sites s
  where s.slug = p_slug and (select count(*) from public.site_reports r where r.user_id = s.user_id) < 50;
$$;

-- The signed-in person's own site, or null.
create function public.site_mine() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', slug, 'site', site, 'extra', extra, 'state', state, 'line', no_line is null,
    'week', (select coalesce(sum(n), 0) from public.site_days d where d.user_id = s.user_id and day > current_date - 7),
    'total', (select coalesce(sum(n), 0) from public.site_days d where d.user_id = s.user_id),
    'friends', (select count(*) from public.site_friends f where f.owner = s.user_id))
  from public.sites s where user_id = auth.uid();
$$;

-- "I came through this site": counts a new, confirmed account as a friend of the site's owner. Three remove the line, for life.
create function public.site_friend(p_slug text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid(); boss uuid; added int;
begin
  if me is null then raise exception 'auth'; end if;
  select user_id into boss from public.sites where slug = p_slug;
  if boss is null or boss = me then return false; end if;
  if not exists (select 1 from auth.users where id = me and email_confirmed_at is not null and created_at > now() - interval '1 day') then return false; end if;
  insert into public.site_friends (friend, owner) values (me, boss) on conflict do nothing;
  get diagnostics added = row_count;
  update public.sites set no_line = 'friends' where user_id = boss and no_line is null
    and (select count(*) from public.site_friends where owner = boss) >= 3;
  return added > 0;
end $$;

-- For the owner's dashboard: every site, those to look at first.
create function public.site_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'total', (select count(*) from public.sites),
    'brought', (select count(*) from public.sites where came_from is not null),
    'sites', (select coalesce(jsonb_agg(x), '[]') from (
      select s.slug, s.state, s.site ->> 'name' as name, s.site ->> 'tag' as tag, s.site -> 'items' as items, s.extra ->> 'phone' as phone, u.email, s.updated_at,
        (select count(*) from public.site_reports r where r.user_id = s.user_id) as reports,
        (select coalesce(sum(n), 0) from public.site_days d where d.user_id = s.user_id) as views
      from public.sites s join auth.users u on u.id = s.user_id
      order by (s.state = 'waiting') desc, reports desc, s.updated_at desc limit 200) x));
$$;

-- The owner's decision on one site. Showing it also settles its reports.
create function public.site_review(p_slug text, p_state text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare boss uuid;
begin
  update public.sites set state = p_state where slug = p_slug returning user_id into boss;
  if p_state = 'live' then
    delete from public.site_reports where user_id = boss;
    delete from public.site_blocks where user_id = boss;
  elsif boss is not null then
    insert into public.site_blocks (user_id) values (boss) on conflict do nothing;
  end if;
  return boss is not null;
end $$;

revoke execute on function public.site_try(text, int, int), public.site_save(uuid, text, jsonb, jsonb, text, text, int), public.site_page(text), public.site_seen(text),
  public.site_report(text), public.site_mine(), public.site_friend(text), public.site_list(), public.site_review(text, text) from public, anon, authenticated;
grant execute on function public.site_page(text), public.site_seen(text), public.site_report(text) to anon, authenticated;
grant execute on function public.site_mine(), public.site_friend(text) to authenticated;
grant execute on function public.site_try(text, int, int), public.site_save(uuid, text, jsonb, jsonb, text, text, int), public.site_list(), public.site_review(text, text) to service_role;

-- The photos: only the server writes them, after the AI has looked at each. (Skipped where there is no Storage.)
do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('sites', 'sites', true, 600000, array['image/jpeg']) on conflict (id) do nothing;
end $$;
