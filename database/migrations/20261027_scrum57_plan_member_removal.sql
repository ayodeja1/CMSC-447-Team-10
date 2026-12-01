-- SCRUM-57: Admins remove other members from projects they belong to.
-- Safe to re-run: it may already be applied to the shared project, so each
-- policy is dropped and recreated with the same definition.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'sitesync_authz') THEN
    RAISE EXCEPTION 'Apply 20261026_scrum14_ticket_permissions.sql first';
  END IF;
  -- Re-running after SCRUM-105 would restore the read policy that p8 replaced.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND policyname = 'p8_memberships_read_self') THEN
    RAISE EXCEPTION 'SCRUM-57 is superseded by 20261128_p8_rls_review.sql; review migration history';
  END IF;
END
$preflight$;

GRANT DELETE ON public.project_memberships TO authenticated;

DROP POLICY IF EXISTS s14_memberships_read ON public.project_memberships;
DROP POLICY IF EXISTS s57_memberships_read ON public.project_memberships;
CREATE POLICY s57_memberships_read ON public.project_memberships FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid()) OR
  ((SELECT sitesync_authz.current_role_name()) = 'Admin' AND sitesync_authz.has_project(project_id))
);

DROP POLICY IF EXISTS s57_memberships_remove ON public.project_memberships;
CREATE POLICY s57_memberships_remove ON public.project_memberships FOR DELETE TO authenticated
USING (
  user_id <> (SELECT auth.uid()) AND
  (SELECT sitesync_authz.current_role_name()) = 'Admin' AND sitesync_authz.has_project(project_id)
);

COMMIT;
