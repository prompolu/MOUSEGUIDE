-- admin_stats reads auth.users, which the server's API role can't. Run it with its owner's rights instead; it stays
-- callable by the server only (execute is granted to service_role alone).
alter function public.admin_stats(int) security definer;
