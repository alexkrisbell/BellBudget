-- Last few digits of the account number, as reported by Plaid. Used to spot the
-- same real account being connected twice (e.g. both spouses on a joint account).
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS mask text;
