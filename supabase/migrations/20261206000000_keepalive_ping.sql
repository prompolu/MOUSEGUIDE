-- For the "keep server awake" GitHub check: free projects pause after a week without activity. It reads no data,
-- so anyone may call it (everything else stays closed to visitors who aren't signed in).
create function public.ping() returns boolean language sql stable set search_path = '' as $$ select true $$;
revoke execute on function public.ping() from public, authenticated;
grant execute on function public.ping() to anon;
