-- Reverts Phase 6 access rules and triggers. The ticket_activity and media
-- tables (which may predate this migration), their rows, stored files and the
-- bucket are kept. Assignments and due dates already saved on tickets are kept.
BEGIN;
DROP POLICY p6_media_objects_cleanup ON storage.objects;
DROP POLICY p6_media_objects_upload ON storage.objects;
DROP POLICY p6_media_objects_read ON storage.objects;
DROP POLICY p6_media_create ON public.media;
DROP POLICY p6_media_read ON public.media;
REVOKE ALL ON public.media FROM authenticated;
ALTER TABLE public.media DROP CONSTRAINT media_mime_type_check;
DROP FUNCTION sitesync_app.can_attach(uuid);
DROP TRIGGER p6_ticket_activity ON public.tickets;
DROP FUNCTION sitesync_app.record_ticket_activity();
DROP POLICY p6_activity_read ON public.ticket_activity;
REVOKE ALL ON public.ticket_activity FROM authenticated;

-- Restore the SCRUM-14 ticket guard exactly.
CREATE OR REPLACE FUNCTION sitesync_authz.guard_ticket_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $fn$
BEGIN
  IF (SELECT auth.uid()) IS NULL AND EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN RETURN NEW; END IF;
  IF sitesync_authz.current_role_name() IS NULL OR NOT sitesync_authz.can_write_revision(OLD.revision_id) THEN
    RAISE EXCEPTION 'Ticket write access denied' USING ERRCODE = '42501';
  END IF;
  IF (NEW.ticket_id, NEW.revision_id, NEW.page_no, NEW.x_norm, NEW.y_norm,
      NEW.creator_id, NEW.assignee_id, NEW.due_date, NEW.created_at)
     IS DISTINCT FROM
     (OLD.ticket_id, OLD.revision_id, OLD.page_no, OLD.x_norm, OLD.y_norm,
      OLD.creator_id, OLD.assignee_id, OLD.due_date, OLD.created_at) THEN
    RAISE EXCEPTION 'Ticket identity, placement and assignment are immutable here' USING ERRCODE = '42501';
  END IF;
  IF sitesync_authz.current_role_name() = 'Contractor' THEN
    IF OLD.assignee_id IS DISTINCT FROM (SELECT auth.uid())
      OR OLD.status = 'Complete' OR NEW.status = 'Complete'
      OR (NEW.title, NEW.description) IS DISTINCT FROM (OLD.title, OLD.description) THEN
      RAISE EXCEPTION 'Contractors may only update assigned open-ticket progress' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END
$fn$;

DROP POLICY p6_tickets_create ON public.tickets;
CREATE POLICY s14_tickets_create ON public.tickets FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT sitesync_authz.current_role_name()) IN ('Project Manager','Admin')
    AND sitesync_authz.can_write_revision(revision_id)
    AND creator_id = (SELECT auth.uid()) AND assignee_id IS NULL AND status = 'Open'
    AND page_no <= (SELECT r.page_count FROM public.drawing_revisions r WHERE r.revision_id = tickets.revision_id)
  );
REVOKE INSERT (assignee_id, due_date), UPDATE (assignee_id, due_date) ON public.tickets FROM authenticated;
DROP TRIGGER p6_check_assignee ON public.tickets;
DROP FUNCTION sitesync_app.check_assignee();
DROP FUNCTION sitesync_app.ticket_project(uuid);
DROP POLICY p6_roles_manager_read ON public.roles;
DROP POLICY p6_memberships_manager_read ON public.project_memberships;
COMMIT;
