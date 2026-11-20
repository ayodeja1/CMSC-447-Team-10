-- Removes Phase 5 access to markups. The table (which may predate this
-- migration), its rows and the revision/page columns are kept.
BEGIN;
DROP POLICY p5_markups_delete ON public.markups;
DROP POLICY p5_markups_create ON public.markups;
DROP POLICY p5_markups_read ON public.markups;
REVOKE ALL ON public.markups FROM authenticated;
ALTER TABLE public.markups DROP CONSTRAINT markups_page_no_check;
DROP FUNCTION sitesync_app.revision_page_count(uuid);
DROP FUNCTION sitesync_app.revision_project(uuid);
COMMIT;
