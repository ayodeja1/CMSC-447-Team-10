-- Reverts Phase 7. Drops document and notification rows (export first if they
-- matter). Stored files are kept; empty buckets are removed.
BEGIN;
DROP TRIGGER p7_notify_approval ON public.users;
DROP TRIGGER p7_notify_comment ON public.comments;
DROP TRIGGER p7_notify_ticket ON public.tickets;
DROP FUNCTION sitesync_app.notify_approval();
DROP FUNCTION sitesync_app.notify_comment();
DROP FUNCTION sitesync_app.notify_ticket_change();
DROP FUNCTION sitesync_app.notify(uuid, text, uuid, uuid, text);
DROP TABLE public.notifications;
DROP POLICY p7_reports_objects_upload ON storage.objects;
DROP POLICY p7_reports_objects_read ON storage.objects;
DROP POLICY p7_documents_objects_delete ON storage.objects;
DROP POLICY p7_documents_objects_upload ON storage.objects;
DROP POLICY p7_documents_objects_read ON storage.objects;
-- The "documents" and "reports" buckets are kept (they may predate this migration).
DROP TABLE public.documents;
COMMIT;
