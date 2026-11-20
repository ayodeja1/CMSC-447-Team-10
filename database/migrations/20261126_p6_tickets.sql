-- Phase 6: ticket assignment and due dates (FR-14, BR-07), status history
-- (FR-17, ticket_activity) and ticket media (FR-21, FR-22, S8).
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'markups') THEN
    RAISE EXCEPTION 'Apply 20261125_p5_markups.sql first';
  END IF;
  -- The SDD ticket_activity and media tables may already exist; they are reused,
  -- unless they already have access policies.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename IN ('ticket_activity','media')) THEN
    RAISE EXCEPTION 'ticket_activity or media already has policies; review them before applying';
  END IF;
  -- An existing "media" bucket is reused, unless it already has object policies.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
      AND (COALESCE(qual, '') || COALESCE(with_check, '')) LIKE '%''media''%') THEN
    RAISE EXCEPTION 'Storage policies for the "media" bucket already exist; review them before applying';
  END IF;
END
$preflight$;

-- ---- Managers can see who is on their projects and which role they hold ----
CREATE POLICY p6_memberships_manager_read ON public.project_memberships FOR SELECT TO authenticated
  USING ((SELECT sitesync_app.is_manager()) AND sitesync_authz.has_project(project_id));
CREATE POLICY p6_roles_manager_read ON public.roles FOR SELECT TO authenticated
  USING ((SELECT sitesync_app.is_manager()));

-- ---- Assignment and due dates ----
CREATE FUNCTION sitesync_app.ticket_project(ticket uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$ SELECT sitesync_app.revision_project(t.revision_id) FROM public.tickets t WHERE t.ticket_id = ticket $fn$;

-- BR-07: the assignee must be an active Contractor who belongs to the project.
CREATE FUNCTION sitesync_app.check_assignee()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  IF NEW.assignee_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id) AND NOT EXISTS (
    SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
    JOIN public.project_memberships m ON m.user_id = u.user_id AND m.project_id = sitesync_app.revision_project(NEW.revision_id)
    WHERE u.user_id = NEW.assignee_id AND u.is_active AND r.name = 'Contractor'
  ) THEN RAISE EXCEPTION 'The assignee must be a Contractor on this project' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER p6_check_assignee BEFORE INSERT OR UPDATE OF assignee_id ON public.tickets
FOR EACH ROW EXECUTE FUNCTION sitesync_app.check_assignee();

GRANT INSERT (assignee_id, due_date), UPDATE (assignee_id, due_date) ON public.tickets TO authenticated;
DROP POLICY s14_tickets_create ON public.tickets;
CREATE POLICY p6_tickets_create ON public.tickets FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT sitesync_authz.current_role_name()) IN ('Project Manager','Admin')
    AND sitesync_authz.can_write_revision(revision_id)
    AND creator_id = (SELECT auth.uid()) AND status = 'Open'
    AND page_no <= (SELECT r.page_count FROM public.drawing_revisions r WHERE r.revision_id = tickets.revision_id)
  );

-- Same rules as SCRUM-14, except managers may now change assignee and due date.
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
  IF (NEW.ticket_id, NEW.revision_id, NEW.page_no, NEW.x_norm, NEW.y_norm, NEW.creator_id, NEW.created_at)
     IS DISTINCT FROM (OLD.ticket_id, OLD.revision_id, OLD.page_no, OLD.x_norm, OLD.y_norm, OLD.creator_id, OLD.created_at) THEN
    RAISE EXCEPTION 'Ticket identity and placement are immutable' USING ERRCODE = '42501';
  END IF;
  IF sitesync_authz.current_role_name() = 'Contractor' THEN
    IF OLD.assignee_id IS DISTINCT FROM (SELECT auth.uid()) OR OLD.status = 'Complete' OR NEW.status = 'Complete'
      OR (NEW.title, NEW.description, NEW.assignee_id, NEW.due_date) IS DISTINCT FROM (OLD.title, OLD.description, OLD.assignee_id, OLD.due_date) THEN
      RAISE EXCEPTION 'Contractors may only update assigned open-ticket progress' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END
$fn$;

-- ---- Status history (FR-17) ----
CREATE TABLE IF NOT EXISTS public.ticket_activity (
  activity_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tickets (ticket_id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES public.users (user_id) ON DELETE RESTRICT,
  old_status public.ticket_status,
  new_status public.ticket_status NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ticket_activity_ticket_idx ON public.ticket_activity (ticket_id, occurred_at);
ALTER TABLE public.ticket_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ticket_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ticket_activity TO authenticated;
CREATE POLICY p6_activity_read ON public.ticket_activity FOR SELECT TO authenticated USING (sitesync_authz.can_read_ticket(ticket_id));

-- Written in the same transaction as the ticket change; append-only for users.
CREATE FUNCTION sitesync_app.record_ticket_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE actor uuid := COALESCE((SELECT auth.uid()), CASE WHEN TG_OP = 'INSERT' THEN NEW.creator_id END);
BEGIN
  IF actor IS NULL THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.ticket_activity (ticket_id, actor_id, old_status, new_status) VALUES (NEW.ticket_id, actor, NULL, NEW.status);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.ticket_activity (ticket_id, actor_id, old_status, new_status) VALUES (NEW.ticket_id, actor, OLD.status, NEW.status);
  END IF;
  RETURN NULL;
END
$fn$;
CREATE TRIGGER p6_ticket_activity AFTER INSERT OR UPDATE OF status ON public.tickets
FOR EACH ROW EXECUTE FUNCTION sitesync_app.record_ticket_activity();

-- ---- Media (photos and videos on a ticket) ----
DO $types$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'media_kind') THEN
    CREATE TYPE public.media_kind AS ENUM ('Photo', 'Video');
  END IF;
END
$types$;

CREATE TABLE IF NOT EXISTS public.media (
  media_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tickets (ticket_id) ON DELETE RESTRICT,
  uploaded_by uuid NOT NULL REFERENCES public.users (user_id) ON DELETE RESTRICT,
  storage_key varchar(512) NOT NULL UNIQUE,
  media_type public.media_kind NOT NULL,
  mime_type varchar(64) NOT NULL,
  file_name varchar(255) NOT NULL CHECK (pg_catalog.btrim(file_name) <> ''),
  size_bytes bigint NOT NULL CHECK (size_bytes >= 1 AND size_bytes <= CASE WHEN media_type = 'Photo' THEN 10485760 ELSE 104857600 END),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((media_type = 'Photo') = (mime_type LIKE 'image/%'))
);
-- Server-made thumbnails (SDD 3.2) need their own key; the SDD table lacked it.
ALTER TABLE public.media ADD COLUMN IF NOT EXISTS thumbnail_key varchar(512);
CREATE UNIQUE INDEX IF NOT EXISTS media_thumbnail_key_key ON public.media (thumbnail_key);
-- Replace the SDD MIME list (no image/heif) with the full list the app accepts.
DO $media_mime$
DECLARE check_name text;
BEGIN
  FOR check_name IN SELECT conname FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.media'::regclass AND contype = 'c' AND pg_catalog.pg_get_constraintdef(oid) LIKE '%image/jpeg%'
  LOOP EXECUTE pg_catalog.format('ALTER TABLE public.media DROP CONSTRAINT %I', check_name); END LOOP;
END
$media_mime$;
ALTER TABLE public.media ADD CONSTRAINT media_mime_type_check
  CHECK (mime_type IN ('image/jpeg','image/png','image/heic','image/heif','video/mp4','video/quicktime'));
CREATE INDEX IF NOT EXISTS media_ticket_idx ON public.media (ticket_id, created_at);
ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.media FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.media TO authenticated;
GRANT INSERT (media_id, ticket_id, uploaded_by, storage_key, thumbnail_key, media_type, mime_type, file_name, size_bytes) ON public.media TO authenticated;

CREATE FUNCTION sitesync_app.can_attach(ticket uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$ SELECT sitesync_authz.can_read_ticket(ticket) AND sitesync_app.can_write_project(sitesync_app.ticket_project(ticket)) $fn$;

CREATE POLICY p6_media_read ON public.media FOR SELECT TO authenticated USING (sitesync_authz.can_read_ticket(ticket_id));
CREATE POLICY p6_media_create ON public.media FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = (SELECT auth.uid()) AND sitesync_app.can_attach(ticket_id)
    AND sitesync_app.path_uuid(storage_key, 1) = sitesync_app.ticket_project(ticket_id) AND sitesync_app.path_uuid(storage_key, 2) = ticket_id
    AND sitesync_app.object_exists('media', storage_key)
    AND (thumbnail_key IS NULL OR (sitesync_app.path_uuid(thumbnail_key, 2) = ticket_id AND sitesync_app.object_exists('media', thumbnail_key)))
  );

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('media', 'media', false, 104857600, ARRAY['image/jpeg','image/png','image/heic','image/heif','video/mp4','video/quicktime'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Path: media/{project_id}/{ticket_id}/{media_id}.{ext} (+ {media_id}_thumb.jpg)
CREATE POLICY p6_media_objects_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'media' AND sitesync_authz.can_read_ticket(sitesync_app.path_uuid(name, 2))
    AND sitesync_app.path_uuid(name, 1) = sitesync_app.ticket_project(sitesync_app.path_uuid(name, 2)));
CREATE POLICY p6_media_objects_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'media' AND sitesync_app.can_attach(sitesync_app.path_uuid(name, 2))
    AND sitesync_app.path_uuid(name, 1) = sitesync_app.ticket_project(sitesync_app.path_uuid(name, 2)));
CREATE POLICY p6_media_objects_cleanup ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'media' AND sitesync_app.can_attach(sitesync_app.path_uuid(name, 2))
    AND NOT EXISTS (SELECT 1 FROM public.media m WHERE m.storage_key = objects.name OR m.thumbnail_key = objects.name));

REVOKE ALL ON FUNCTION sitesync_app.ticket_project(uuid), sitesync_app.check_assignee(), sitesync_app.record_ticket_activity(), sitesync_app.can_attach(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sitesync_app.ticket_project(uuid), sitesync_app.can_attach(uuid) TO authenticated;

COMMIT;
