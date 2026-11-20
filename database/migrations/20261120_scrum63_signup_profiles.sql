-- SCRUM-63/64 self sign-up profiles. Apply once per target database, after SCRUM-14.
-- Supabase Auth inserts auth.users at signUp time (before any email confirmation),
-- so a trigger creates the matching public.users profile even when no session is
-- returned. New profiles get the 'Pending' role, which grants no project access
-- (sitesync_authz only recognizes Contractor, Project Manager and Admin). An Admin
-- approves by assigning a real role, or rejects by assigning 'Denied'.
-- Users may read only their own profile and role so the app can show that status.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Apply through a trusted migration owner with BYPASSRLS';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'sitesync_authz') THEN
    RAISE EXCEPTION 'Apply the SCRUM-14 permission migration first';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'sitesync_provisioning') THEN
    RAISE EXCEPTION 'sitesync_provisioning already exists; review migration history instead of overwriting it';
  END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_attribute
      WHERE attrelid = 'auth.users'::regclass AND attname IN ('id','email','raw_user_meta_data') AND NOT attisdropped) <> 3 THEN
    RAISE EXCEPTION 'auth.users does not have the expected Supabase Auth columns';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND policyname LIKE 's63_%') THEN
    RAISE EXCEPTION 'SCRUM-63 policies already exist; review migration history';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND cmd <> 'SELECT') THEN
    RAISE EXCEPTION 'Existing write policies on public.users need review';
  END IF;
END
$preflight$;

-- Waiting states. Neither name is recognized by sitesync_authz.current_role_name().
-- The live roles table only allowed the three application roles; widen that check.
ALTER TABLE public.roles DROP CONSTRAINT IF EXISTS roles_name_check;
ALTER TABLE public.roles ADD CONSTRAINT roles_name_check
  CHECK (name IN ('Admin', 'Project Manager', 'Contractor', 'Pending', 'Denied'));
INSERT INTO public.roles (role_id, name)
SELECT gen_random_uuid(), waiting.name FROM (VALUES ('Pending'), ('Denied')) AS waiting(name)
WHERE NOT EXISTS (SELECT 1 FROM public.roles r WHERE r.name = waiting.name);

-- Self-only reads (permissive, OR-ed with the SCRUM-14 policies). Columns stay
-- limited by the existing SCRUM-14 column grants; no new grants are added.
CREATE POLICY s63_users_read_self ON public.users FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY s63_roles_read_own ON public.roles FOR SELECT TO authenticated
  USING (role_id = (SELECT u.role_id FROM public.users u WHERE u.user_id = (SELECT auth.uid())));

CREATE SCHEMA sitesync_provisioning;
REVOKE ALL ON SCHEMA sitesync_provisioning FROM PUBLIC, anon, authenticated;

-- Runs as the migration owner. Only id, email and a trimmed display name are
-- copied; the role is always 'Pending' so sign-up metadata can never select a role.
CREATE FUNCTION sitesync_provisioning.create_signup_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  address text := pg_catalog.lower(pg_catalog.btrim(NEW.email));
  label text;
  pending uuid := (SELECT r.role_id FROM public.roles r WHERE r.name = 'Pending');
BEGIN
  -- Phone/anonymous identities or oversized addresses get no profile here.
  IF address IS NULL OR address = '' OR pg_catalog.length(address) > 254 THEN RETURN NEW; END IF;
  label := pg_catalog.btrim(pg_catalog.regexp_replace(
    COALESCE(NEW.raw_user_meta_data ->> 'display_name', ''), '[[:cntrl:]]', '', 'g'));
  IF label = '' THEN label := pg_catalog.split_part(address, '@', 1); END IF;
  label := pg_catalog.btrim(pg_catalog.left(label, 80));
  IF label = '' THEN label := 'New user'; END IF;
  -- Never fail Auth sign-up: an existing profile (same id or email) is left
  -- untouched for an Admin to reconcile.
  INSERT INTO public.users (user_id, email, display_name, role_id, is_active)
  VALUES (NEW.id, address, label, pending, true)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION sitesync_provisioning.create_signup_profile() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER s63_create_signup_profile AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION sitesync_provisioning.create_signup_profile();

COMMIT;
