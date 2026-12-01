-- SDD 3.2: stored punch list reports are kept 30 days.
-- Files must be removed through the Storage API: deleting storage.objects rows in
-- SQL leaves the file behind (or is blocked on current Supabase projects). So:
--   * public.expired_reports(days) lists expired report paths (Admins only);
--   * the policies below let an Admin read and delete *expired* reports;
--   * backend/scripts/cleanup-reports.mjs signs in as an Admin and removes
--     them; .github/workflows/report-retention.yml runs it daily.
-- Unexpired reports stay undeletable for everyone (no general delete policy).
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.tickets'::regclass AND conname = 'tickets_description_trimmed_check') THEN
    RAISE EXCEPTION 'Apply 20261129_p9_ticket_description_optional.sql first';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'expired_reports') THEN
    RAISE EXCEPTION 'public.expired_reports already exists; review migration history';
  END IF;
END
$preflight$;

CREATE FUNCTION sitesync_app.report_expired(created timestamptz, retention_days integer DEFAULT 30)
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $fn$ SELECT created IS NOT NULL AND created < pg_catalog.now() - pg_catalog.make_interval(days => GREATEST(retention_days, 30)) $fn$;

-- Retention can be lengthened but never shortened below 30 days.
CREATE FUNCTION public.expired_reports(retention_days integer DEFAULT 30)
RETURNS TABLE (name text, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  IF NOT sitesync_app.is_admin() THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT o.name::text, o.created_at FROM storage.objects o
    WHERE o.bucket_id = 'reports' AND sitesync_app.report_expired(o.created_at, retention_days)
    ORDER BY o.created_at LIMIT 1000;
END
$fn$;
REVOKE ALL ON FUNCTION public.expired_reports(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expired_reports(integer) TO authenticated;
REVOKE ALL ON FUNCTION sitesync_app.report_expired(timestamptz, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sitesync_app.report_expired(timestamptz, integer) TO authenticated;

CREATE POLICY p10_reports_expired_admin_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'reports' AND (SELECT sitesync_app.is_admin()) AND sitesync_app.report_expired(created_at));
CREATE POLICY p10_reports_expired_admin_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'reports' AND (SELECT sitesync_app.is_admin()) AND sitesync_app.report_expired(created_at));

COMMIT;
