-- Phase 2: users may edit their own display name (Settings → Profile).
-- Only the display_name column is granted, and only on the caller's own row.
-- Role, activity flag and email stay unwritable by application users.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 's63_users_read_self') THEN
    RAISE EXCEPTION 'Apply 20261120_scrum63_signup_profiles.sql first';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'p2_users_update_self') THEN
    RAISE EXCEPTION 'Phase 2 profile policy already exists';
  END IF;
END
$preflight$;

GRANT UPDATE (display_name) ON public.users TO authenticated;
CREATE POLICY p2_users_update_self ON public.users FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

COMMIT;
