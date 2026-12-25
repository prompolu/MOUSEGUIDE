-- The owner sees the whole site before deciding, puts online only what they saw, and hiding one takes its photos away.

create or replace function public.site_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'total', (select count(*) from public.sites),
    'brought', (select count(*) from public.sites where came_from is not null),
    'sites', (select coalesce(jsonb_agg(x), '[]') from (
      select s.slug, s.state, s.site, s.extra, s.no_line is null as line, u.email, s.updated_at,
        (select count(*) from public.site_reports r where r.user_id = s.user_id) as reports,
        (select coalesce(sum(n), 0) from public.site_days d where d.user_id = s.user_id) as views
      from public.sites s join auth.users u on u.id = s.user_id
      order by (s.state = 'waiting') desc, reports desc, s.updated_at desc limit 200) x));
$$;

-- p_seen: the site's updated_at when the owner looked. False when it has changed since, or is gone.
drop function public.site_review(text, text);
create function public.site_review(p_slug text, p_state text, p_seen timestamptz default null) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare boss uuid;
begin
  update public.sites set state = p_state, extra = case when p_state = 'hidden' then extra || '{"cover": "", "photos": {}}' else extra end
  where slug = p_slug and (p_state <> 'live' or updated_at = p_seen) returning user_id into boss;
  if boss is null then return false; end if;
  if p_state = 'live' then
    delete from public.site_reports where user_id = boss;
    delete from public.site_blocks where user_id = boss;
  else
    insert into public.site_blocks (user_id) values (boss) on conflict do nothing;
  end if;
  return true;
end $$;
revoke execute on function public.site_review(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.site_review(text, text, timestamptz) to service_role;
