BEGIN;
DROP POLICY p10_reports_expired_admin_delete ON storage.objects;
DROP POLICY p10_reports_expired_admin_read ON storage.objects;
DROP FUNCTION public.expired_reports(integer);
DROP FUNCTION sitesync_app.report_expired(timestamptz, integer);
COMMIT;
