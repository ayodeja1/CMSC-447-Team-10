-- Removes Phase 4 access rules and the sheet columns. Revisions and stored files
-- are kept. The "drawings" bucket is removed only when it is empty.
BEGIN;
DROP POLICY p4_drawings_objects_cleanup ON storage.objects;
DROP POLICY p4_drawings_objects_upload ON storage.objects;
DROP POLICY p4_drawings_objects_read ON storage.objects;
DROP TRIGGER p4_number_revision ON public.drawing_revisions;
DROP FUNCTION sitesync_app.number_revision();
DROP POLICY p4_revisions_create ON public.drawing_revisions;
DROP POLICY p4_revisions_read ON public.drawing_revisions;
REVOKE INSERT (drawing_id, storage_key, mime_type, page_count, size_bytes, uploaded_by) ON public.drawing_revisions FROM authenticated;
DROP POLICY p4_drawings_update ON public.drawings;
DROP POLICY p4_drawings_create ON public.drawings;
REVOKE INSERT (project_id, title, discipline, sheet_number), UPDATE (title, discipline, sheet_number) ON public.drawings FROM authenticated;
DROP INDEX public.drawings_project_sheet_number_key;
ALTER TABLE public.drawings DROP COLUMN sheet_number, DROP COLUMN discipline;
DROP FUNCTION sitesync_app.object_exists(text, text);
DROP FUNCTION sitesync_app.path_uuid(text, integer);
DROP FUNCTION sitesync_app.can_write_project(uuid);
DROP FUNCTION sitesync_app.is_manager();
-- The "drawings" bucket is kept (it may predate this migration).
COMMIT;
