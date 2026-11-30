-- MouseGuide's macOS signing key (a free, self-signed code-signing certificate). A stable signature lets macOS keep
-- the Screen Recording and Accessibility permissions across updates, and lets the app install only updates signed
-- with this key. The key is created once by the GitHub build (see .github/workflows/build.yml) and kept here, in the
-- encrypted Vault; only the signing-key function reads it, and only for GitHub's own build of this repository.

-- The functions may also read the signing key.
create or replace function public.app_secret(p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = p_name and p_name in ('GEMINI_API_KEY', 'ANTHROPIC_API_KEY', 'CONNECTOR_KEY', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
                                     'MAC_SIGNING_P12', 'MAC_SIGNING_PASSWORD')
  limit 1;
$$;
revoke execute on function public.app_secret(text) from public, anon, authenticated;
grant execute on function public.app_secret(text) to service_role;

-- Stores the signing key the first time only: an existing key is never replaced (that would break updates and make
-- macOS forget the permissions), so a stolen build token can't swap in its own key.
create function public.store_signing_key(p_p12 text, p_password text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('mouseguide-signing-key'));
  if exists (select 1 from vault.secrets where name in ('MAC_SIGNING_P12', 'MAC_SIGNING_PASSWORD')) then return false; end if;
  perform vault.create_secret(p_p12, 'MAC_SIGNING_P12', 'MouseGuide macOS signing certificate and key (PKCS#12, base64)');
  perform vault.create_secret(p_password, 'MAC_SIGNING_PASSWORD', 'Password of MAC_SIGNING_P12');
  return true;
end $$;
revoke execute on function public.store_signing_key(text, text) from public, anon, authenticated;
grant execute on function public.store_signing_key(text, text) to service_role;
