-- SCRUM-105 RLS review fixes (docs/RLS-REVIEW.md).
-- G-1 (FR-04): SCRUM-57 replaced the SCRUM-14 membership read policy and lost its
--      "approved, active role" condition, so Pending, Denied and deactivated
--      accounts could still list their own project memberships.
-- G-2 (BR-10 integrity): managers could delete a document's file from Storage
--      while the documents row still pointed at it. Files may now be deleted only
--      after their row is gone (the API already deletes the row first).
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'documents') THEN
    RAISE EXCEPTION 'Apply 20261127_p7_documents_notifications.sql first';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE policyname IN ('p8_memberships_read_self', 'p8_documents_objects_delete')) THEN
    RAISE EXCEPTION 'SCRUM-105 policies already exist; review migration history';
  END IF;
END
$preflight$;

-- G-1. Admins keep global reads through p3_memberships_admin_read, and managers
-- keep project reads through p6_memberships_manager_read.
DROP POLICY IF EXISTS s57_memberships_read ON public.project_memberships;
CREATE POLICY p8_memberships_read_self ON public.project_memberships FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT sitesync_authz.current_role_name()) IS NOT NULL);

-- G-2.
DROP POLICY p7_documents_objects_delete ON storage.objects;
CREATE POLICY p8_documents_objects_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'documents' AND (SELECT sitesync_app.is_manager()) AND sitesync_app.can_write_project(sitesync_app.path_uuid(name, 1))
    AND NOT EXISTS (SELECT 1 FROM public.documents d WHERE d.storage_key = objects.name));

COMMIT;
