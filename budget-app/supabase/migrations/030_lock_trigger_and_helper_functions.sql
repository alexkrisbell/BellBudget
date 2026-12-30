-- Supabase flagged five SECURITY DEFINER functions as callable by signed-out
-- visitors through /rest/v1/rpc. None of them is called by the app directly.
--
-- Three are trigger functions. Postgres checks EXECUTE only when a trigger is
-- created, not when it fires, so revoking it doesn't stop the triggers on
-- auth.users and households from running.
REVOKE ALL ON FUNCTION public.create_household_streak() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_auth_user_updated() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

-- Two are RLS helpers. Every policy that uses them is for the authenticated
-- role, so signed-in users keep EXECUTE and signed-out visitors lose it.
REVOKE ALL ON FUNCTION public.is_household_member(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.budget_item_household_check(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_household_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.budget_item_household_check(uuid) TO authenticated;

-- Separate warning: set_updated_at has no fixed search_path.
ALTER FUNCTION public.set_updated_at() SET search_path = public;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
