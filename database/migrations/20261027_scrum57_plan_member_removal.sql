BEGIN;

GRANT DELETE ON public.project_memberships TO authenticated;

DROP POLICY IF EXISTS s14_memberships_read ON public.project_memberships;
CREATE POLICY s57_memberships_read ON public.project_memberships FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid()) OR
  ((SELECT sitesync_authz.current_role_name()) = 'Admin' AND sitesync_authz.has_project(project_id))
);

CREATE POLICY s57_memberships_remove ON public.project_memberships FOR DELETE TO authenticated
USING (
  user_id <> (SELECT auth.uid()) AND
  (SELECT sitesync_authz.current_role_name()) = 'Admin' AND sitesync_authz.has_project(project_id)
);

COMMIT;
