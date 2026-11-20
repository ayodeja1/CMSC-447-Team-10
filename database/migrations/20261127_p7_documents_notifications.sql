-- Phase 7: project documents, punch list report storage (FR-27) and in-app
-- notifications (assignment, status change, new comment, account approved).
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'ticket_activity') THEN
    RAISE EXCEPTION 'Apply 20261126_p6_tickets.sql first';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname IN ('documents','notifications')) THEN
    RAISE EXCEPTION 'documents or notifications already exists; review before applying';
  END IF;
  -- Existing "documents"/"reports" buckets are reused, unless they already have object policies.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
      AND ((COALESCE(qual, '') || COALESCE(with_check, '')) LIKE '%''documents''%' OR (COALESCE(qual, '') || COALESCE(with_check, '')) LIKE '%''reports''%')) THEN
    RAISE EXCEPTION 'Storage policies for the "documents" or "reports" bucket already exist; review them before applying';
  END IF;
END
$preflight$;

-- ---- Documents ----
CREATE TABLE public.documents (
  document_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (project_id) ON DELETE RESTRICT,
  file_name varchar(255) NOT NULL CHECK (pg_catalog.btrim(file_name) <> ''),
  storage_key varchar(512) NOT NULL UNIQUE,
  mime_type varchar(100) NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 1 AND size_bytes <= 52428800),
  uploaded_by uuid NOT NULL REFERENCES public.users (user_id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_project_idx ON public.documents (project_id, created_at DESC);
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.documents TO authenticated;
GRANT INSERT (document_id, project_id, file_name, storage_key, mime_type, size_bytes, uploaded_by) ON public.documents TO authenticated;
CREATE POLICY p7_documents_read ON public.documents FOR SELECT TO authenticated USING (sitesync_authz.has_project(project_id));
CREATE POLICY p7_documents_create ON public.documents FOR INSERT TO authenticated
  WITH CHECK ((SELECT sitesync_app.is_manager()) AND uploaded_by = (SELECT auth.uid()) AND sitesync_app.can_write_project(project_id)
    AND sitesync_app.path_uuid(storage_key, 1) = project_id AND sitesync_app.object_exists('documents', storage_key));
CREATE POLICY p7_documents_delete ON public.documents FOR DELETE TO authenticated
  USING ((SELECT sitesync_app.is_manager()) AND sitesync_app.can_write_project(project_id));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('documents', 'documents', false, 52428800, ARRAY['application/pdf','image/png','image/jpeg','text/plain','text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']),
  ('reports', 'reports', false, 52428800, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- documents/{project_id}/{document_id}.{ext}
CREATE POLICY p7_documents_objects_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND sitesync_authz.has_project(sitesync_app.path_uuid(name, 1)));
CREATE POLICY p7_documents_objects_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND (SELECT sitesync_app.is_manager()) AND sitesync_app.can_write_project(sitesync_app.path_uuid(name, 1)));
CREATE POLICY p7_documents_objects_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'documents' AND (SELECT sitesync_app.is_manager()) AND sitesync_app.can_write_project(sitesync_app.path_uuid(name, 1)));
-- reports/{project_id}/{yyyyMMdd-HHmmss}_{report_id}.pdf (Project Managers and Admins)
CREATE POLICY p7_reports_objects_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'reports' AND (SELECT sitesync_app.is_manager()) AND sitesync_authz.has_project(sitesync_app.path_uuid(name, 1)));
CREATE POLICY p7_reports_objects_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'reports' AND (SELECT sitesync_app.is_manager()) AND sitesync_authz.has_project(sitesync_app.path_uuid(name, 1)));

-- ---- Notifications ----
CREATE TABLE public.notifications (
  notification_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (user_id) ON DELETE RESTRICT,
  kind varchar(30) NOT NULL CHECK (kind IN ('ticket_assigned','status_changed','comment_added','account_approved')),
  project_id uuid REFERENCES public.projects (project_id) ON DELETE RESTRICT,
  ticket_id uuid REFERENCES public.tickets (ticket_id) ON DELETE RESTRICT,
  message varchar(300) NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON public.notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON public.notifications (user_id) WHERE read_at IS NULL;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
CREATE POLICY p7_notifications_read ON public.notifications FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY p7_notifications_mark ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

CREATE FUNCTION sitesync_app.notify(recipient uuid, kind text, project uuid, ticket uuid, message text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  -- Never notify people about their own actions.
  IF recipient IS NULL OR recipient = (SELECT auth.uid()) THEN RETURN; END IF;
  INSERT INTO public.notifications (user_id, kind, project_id, ticket_id, message) VALUES (recipient, kind, project, ticket, pg_catalog.left(message, 300));
END
$fn$;

CREATE FUNCTION sitesync_app.notify_ticket_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE project uuid := sitesync_app.revision_project(NEW.revision_id);
BEGIN
  IF NEW.assignee_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id) THEN
    PERFORM sitesync_app.notify(NEW.assignee_id, 'ticket_assigned', project, NEW.ticket_id, 'Ticket assigned to you: ' || NEW.title);
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM sitesync_app.notify(NEW.assignee_id, 'status_changed', project, NEW.ticket_id, '“' || NEW.title || '” changed from ' || OLD.status || ' to ' || NEW.status);
    IF NEW.creator_id IS DISTINCT FROM NEW.assignee_id THEN
      PERFORM sitesync_app.notify(NEW.creator_id, 'status_changed', project, NEW.ticket_id, '“' || NEW.title || '” changed from ' || OLD.status || ' to ' || NEW.status);
    END IF;
  END IF;
  RETURN NULL;
END
$fn$;
CREATE TRIGGER p7_notify_ticket AFTER INSERT OR UPDATE OF assignee_id, status ON public.tickets
FOR EACH ROW EXECUTE FUNCTION sitesync_app.notify_ticket_change();

CREATE FUNCTION sitesync_app.notify_comment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE t record;
BEGIN
  SELECT ticket_id, revision_id, title, creator_id, assignee_id INTO t FROM public.tickets WHERE ticket_id = NEW.ticket_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM sitesync_app.notify(t.assignee_id, 'comment_added', sitesync_app.revision_project(t.revision_id), t.ticket_id, 'New comment on “' || t.title || '”');
  IF t.creator_id IS DISTINCT FROM t.assignee_id THEN
    PERFORM sitesync_app.notify(t.creator_id, 'comment_added', sitesync_app.revision_project(t.revision_id), t.ticket_id, 'New comment on “' || t.title || '”');
  END IF;
  RETURN NULL;
END
$fn$;
CREATE TRIGGER p7_notify_comment AFTER INSERT ON public.comments
FOR EACH ROW EXECUTE FUNCTION sitesync_app.notify_comment();

CREATE FUNCTION sitesync_app.notify_approval()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE old_name text := (SELECT r.name FROM public.roles r WHERE r.role_id = OLD.role_id);
DECLARE new_name text := (SELECT r.name FROM public.roles r WHERE r.role_id = NEW.role_id);
BEGIN
  IF NEW.role_id IS DISTINCT FROM OLD.role_id AND COALESCE(old_name, 'Pending') IN ('Pending','Denied')
     AND new_name IN ('Admin','Project Manager','Contractor') THEN
    PERFORM sitesync_app.notify(NEW.user_id, 'account_approved', NULL, NULL, 'Your account was approved as ' || new_name || '. Welcome to SiteSync.');
  END IF;
  RETURN NULL;
END
$fn$;
CREATE TRIGGER p7_notify_approval AFTER UPDATE OF role_id ON public.users
FOR EACH ROW EXECUTE FUNCTION sitesync_app.notify_approval();

REVOKE ALL ON FUNCTION sitesync_app.notify(uuid, text, uuid, uuid, text), sitesync_app.notify_ticket_change(), sitesync_app.notify_comment(), sitesync_app.notify_approval() FROM PUBLIC, anon, authenticated;

COMMIT;
