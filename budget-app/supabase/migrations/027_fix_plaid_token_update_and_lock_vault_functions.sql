-- Same bug as 026: a raw UPDATE on vault.secrets is denied, so tokens from a
-- Plaid re-connect were never saved.
CREATE OR REPLACE FUNCTION public.vault_update_plaid_token(p_secret_id uuid, p_access_token text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, vault AS $$
BEGIN
  PERFORM vault.update_secret(p_secret_id, p_access_token);
END;
$$;

-- Earlier migrations revoked these from PUBLIC only, but Supabase also grants
-- EXECUTE to anon and authenticated directly. Only the server (service_role)
-- may read or change stored bank/brokerage tokens.
DO $$
DECLARE f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'vault\_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;
END $$;
