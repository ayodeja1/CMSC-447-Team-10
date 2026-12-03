-- Restores the pre-SCRUM-105 policies exactly.
BEGIN;
DROP POLICY p8_documents_objects_delete ON storage.objects;
CREATE POLICY p7_documents_objects_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'documents' AND (SELECT sitesync_app.is_manager()) AND sitesync_app.can_write_project(sitesync_app.path_uuid(name, 1)));
DROP POLICY p8_memberships_read_self ON public.project_memberships;
CREATE POLICY s57_memberships_read ON public.project_memberships FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid()) OR
  ((SELECT sitesync_authz.current_role_name()) = 'Admin' AND sitesync_authz.has_project(project_id))
);
COMMIT;
