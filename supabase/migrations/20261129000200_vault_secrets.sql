-- Lets the edge functions read their API keys from the encrypted Vault when they aren't set as function secrets.
-- Only the server (service role) may call it, and only for the app's own key names.
create function public.app_secret(p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = p_name and p_name in ('GEMINI_API_KEY', 'ANTHROPIC_API_KEY')
  limit 1;
$$;
revoke execute on function public.app_secret(text) from public, anon, authenticated;
grant execute on function public.app_secret(text) to service_role;
