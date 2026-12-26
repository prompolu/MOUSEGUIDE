-- While the owner looks at every new site, a change of its text, number or Instagram waits for them too: an approved site
-- could otherwise become anything. Reports stay when a site is deleted, and the next site of that account waits.

alter table public.site_reports drop constraint site_reports_user_id_fkey,
  add constraint site_reports_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade;

create or replace function public.site_save(p_user uuid, p_slug text, p_site jsonb, p_extra jsonb, p_state text, p_from text, p_first int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s text := nullif(p_slug, ''); r public.sites; i int := 1;
begin
  update public.sites set site = coalesce(p_site, site), extra = p_extra, updated_at = now(),
    state = case when state <> 'live' then state -- a hidden or waiting site can't free itself with an edit
      when (coalesce(p_site, site) <> site or p_extra ->> 'phone' is distinct from extra ->> 'phone' or p_extra ->> 'insta' is distinct from extra ->> 'insta')
        and (select count(*) from public.sites) <= p_first then 'waiting'
      else p_state end
  where user_id = p_user returning * into r;
  if not found then
    loop
      begin
        insert into public.sites (user_id, slug, site, extra, state, came_from, no_line)
        values (p_user, coalesce(s, 'site-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)), p_site, p_extra, case when exists (select 1 from public.site_blocks b where b.user_id = p_user) then 'hidden'
            when (select count(*) from public.sites) < p_first or exists (select 1 from public.site_reports x where x.user_id = p_user) then 'waiting' else p_state end,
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
