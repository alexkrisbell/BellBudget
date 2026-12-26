-- These run as the owner (bypassing RLS) and take a household id without
-- checking membership, so anyone who knew an id could read that household's
-- totals. The app doesn't call either one.
REVOKE ALL ON FUNCTION public.get_dashboard_data(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_budget_thresholds(uuid, uuid, integer, integer) FROM PUBLIC, anon, authenticated;
