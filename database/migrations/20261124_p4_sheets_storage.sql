-- Phase 4: sheets (drawings) with discipline and sheet number, drawing revisions
-- uploaded to a private Storage bucket (SDD FR-07..FR-10, BR-10, Section 3.2).
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'sitesync_app') THEN
    RAISE EXCEPTION 'Apply 20261123_p3_admin.sql first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'storage') THEN
    RAISE EXCEPTION 'Supabase Storage (schema storage) is required';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = 'public.drawings'::regclass AND attname = 'discipline' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'drawings.discipline already exists; review migration history';
  END IF;
  -- An existing "drawings" bucket is reused, unless it already has object policies.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
      AND (COALESCE(qual, '') || COALESCE(with_check, '')) LIKE '%''drawings''%') THEN
    RAISE EXCEPTION 'Storage policies for the "drawings" bucket already exist; review them before applying';
  END IF;
END
$preflight$;

-- ---- Helpers ----
CREATE FUNCTION sitesync_app.is_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$ SELECT COALESCE(sitesync_authz.current_role_name() IN ('Project Manager','Admin'), false) $fn$;

-- Member of an active (non-archived) project.
CREATE FUNCTION sitesync_app.can_write_project(project uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT sitesync_authz.has_project(project) AND EXISTS (SELECT 1 FROM public.projects p WHERE p.project_id = project AND p.archived_at IS NULL)
$fn$;

-- n-th folder of a Storage object path as a uuid, or NULL when it is not one.
CREATE FUNCTION sitesync_app.path_uuid(path text, part integer)
RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path = ''
AS $fn$
  SELECT CASE WHEN (pg_catalog.string_to_array(path, '/'))[part] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    THEN ((pg_catalog.string_to_array(path, '/'))[part])::uuid END
$fn$;

CREATE FUNCTION sitesync_app.object_exists(bucket text, path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$ SELECT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = bucket AND o.name = path) $fn$;

-- ---- Sheets ----
ALTER TABLE public.drawings
  ADD COLUMN discipline varchar(40) NOT NULL DEFAULT 'General'
    CONSTRAINT drawings_discipline_check CHECK (discipline IN ('Architectural','Structural','Mechanical','Electrical','Plumbing','Civil','Landscape','General')),
  ADD COLUMN sheet_number varchar(20) NOT NULL DEFAULT ''
    CONSTRAINT drawings_sheet_number_check CHECK (sheet_number = pg_catalog.btrim(sheet_number));
CREATE UNIQUE INDEX drawings_project_sheet_number_key ON public.drawings (project_id, sheet_number) WHERE sheet_number <> '';

GRANT INSERT (project_id, title, discipline, sheet_number), UPDATE (title, discipline, sheet_number) ON public.drawings TO authenticated;
CREATE POLICY p4_drawings_create ON public.drawings FOR INSERT TO authenticated
  WITH CHECK ((SELECT sitesync_app.is_manager()) AND sitesync_app.can_write_project(project_id));
CREATE POLICY p4_drawings_update ON public.drawings FOR UPDATE TO authenticated
  USING ((SELECT sitesync_app.is_manager()) AND sitesync_app.can_write_project(project_id))
  WITH CHECK ((SELECT sitesync_app.is_manager()) AND sitesync_app.can_write_project(project_id));

-- ---- Revisions: inserted only after the file exists in Storage (BR-10) ----
GRANT INSERT (drawing_id, storage_key, mime_type, page_count, size_bytes, uploaded_by) ON public.drawing_revisions TO authenticated;
CREATE POLICY p4_revisions_create ON public.drawing_revisions FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT sitesync_app.is_manager()) AND uploaded_by = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.drawings d WHERE d.drawing_id = drawing_revisions.drawing_id
      AND sitesync_app.can_write_project(d.project_id)
      AND sitesync_app.path_uuid(storage_key, 1) = d.project_id AND sitesync_app.path_uuid(storage_key, 2) = d.drawing_id)
    AND sitesync_app.object_exists('drawings', storage_key)
  );

-- The SCRUM-14 read policy looks the revision up by id, which cannot see a row
-- being inserted, so INSERT … RETURNING failed. This equivalent policy checks the
-- parent drawing's project instead.
CREATE POLICY p4_revisions_read ON public.drawing_revisions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.drawings d WHERE d.drawing_id = drawing_revisions.drawing_id AND sitesync_authz.has_project(d.project_id)));

CREATE FUNCTION sitesync_app.number_revision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  -- Serialize numbering per drawing; the unique (drawing_id, revision_no) key backs this up.
  PERFORM 1 FROM public.drawings d WHERE d.drawing_id = NEW.drawing_id FOR UPDATE;
  NEW.revision_no := COALESCE((SELECT max(r.revision_no) FROM public.drawing_revisions r WHERE r.drawing_id = NEW.drawing_id), 0) + 1;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER p4_number_revision BEFORE INSERT ON public.drawing_revisions
FOR EACH ROW WHEN (NOT sitesync_app.is_owner_maintenance()) EXECUTE FUNCTION sitesync_app.number_revision();

-- ---- Storage bucket and object policies ----
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('drawings', 'drawings', false, 52428800, ARRAY['application/pdf','image/png','image/jpeg'])
-- Reused if it already exists: forced private, with the drawing limits.
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Path: drawings/{project_id}/{drawing_id}/rev-….{ext}
CREATE POLICY p4_drawings_objects_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'drawings' AND sitesync_authz.has_project(sitesync_app.path_uuid(name, 1)));
CREATE POLICY p4_drawings_objects_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'drawings' AND (SELECT sitesync_app.is_manager())
    AND sitesync_app.can_write_project(sitesync_app.path_uuid(name, 1))
    AND EXISTS (SELECT 1 FROM public.drawings d WHERE d.drawing_id = sitesync_app.path_uuid(name, 2) AND d.project_id = sitesync_app.path_uuid(name, 1))
  );
-- Lets the API clean up a file whose revision row could not be created.
CREATE POLICY p4_drawings_objects_cleanup ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'drawings' AND (SELECT sitesync_app.is_manager()) AND sitesync_app.can_write_project(sitesync_app.path_uuid(name, 1))
    AND NOT EXISTS (SELECT 1 FROM public.drawing_revisions r WHERE r.storage_key = objects.name)
  );

REVOKE ALL ON FUNCTION sitesync_app.is_manager(), sitesync_app.can_write_project(uuid), sitesync_app.path_uuid(text, integer),
  sitesync_app.object_exists(text, text), sitesync_app.number_revision() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sitesync_app.is_manager(), sitesync_app.can_write_project(uuid), sitesync_app.path_uuid(text, integer),
  sitesync_app.object_exists(text, text) TO authenticated;

COMMIT;
