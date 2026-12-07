-- The guide function may also read the OpenRouter key (the chat's last fallback, free models only) from the Vault.
create or replace function public.app_secret(p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = p_name and p_name in ('GEMINI_API_KEY', 'ANTHROPIC_API_KEY', 'CONNECTOR_KEY', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
                                     'MAC_SIGNING_P12', 'MAC_SIGNING_PASSWORD', 'GROQ_API_KEY', 'OPENROUTER_API_KEY')
  limit 1;
$$;
revoke execute on function public.app_secret(text) from public, anon, authenticated;
grant execute on function public.app_secret(text) to service_role;
