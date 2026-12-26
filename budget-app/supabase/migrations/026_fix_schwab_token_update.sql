-- The postgres role has no UPDATE privilege on vault.secrets, so the original
-- raw UPDATE failed with "permission denied for table secrets" on every call:
-- refreshed and re-authorized Schwab tokens were never actually saved.
-- vault.update_secret() is the supported way to change a secret.
CREATE OR REPLACE FUNCTION public.vault_update_schwab_token(p_secret_id uuid, p_token text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, vault AS $$
BEGIN
  PERFORM vault.update_secret(p_secret_id, p_token);
END;
$$;
