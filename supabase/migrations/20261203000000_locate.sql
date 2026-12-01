-- Second, zoomed look at a guide step's target (guide function, mode "locate"): allowed only inside the user's own
-- live task, at most 40 per task (as many as steps), so it can't be used to spend the shared AI quota.
alter table public.tasks add column locates int not null default 0;

create function public.locate_task(p_task uuid, p_user uuid) returns boolean
language sql set search_path = '' as $$
  with updated as (
    update public.tasks set locates = locates + 1
    where id = p_task and user_id = p_user and locates < 40 and created_at > now() - interval '1 hour'
    returning 1
  )
  select exists (select 1 from updated);
$$;

-- Takes a user id, so only the server may call it.
revoke execute on function public.locate_task(uuid, uuid) from public, anon, authenticated;
