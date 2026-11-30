-- Defense in depth. Users reach these tables only through row-level security, and only the server (with its own
-- key) writes them. Remove Supabase's default grants so one wrong policy later can't open them up.
revoke all on public.tasks, public.chat_usage, public.app_errors from anon, authenticated;
revoke all on public.profiles from anon;
revoke insert, update, delete, truncate, references, trigger on public.profiles from authenticated; -- read own plan only

-- Tables and functions added later start closed too: their migration must grant what it needs.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
