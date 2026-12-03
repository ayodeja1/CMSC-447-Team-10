-- Phase 5: saved markups per drawing revision and page, with named layers
-- (SDD FR-23, FR-24). Geometry is normalized page coordinates (0..1).
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'sitesync_app' AND p.proname = 'can_write_project') THEN
    RAISE EXCEPTION 'Apply 20261124_p4_sheets_storage.sql first';
  END IF;
  -- The SDD markups table (per ticket) may already exist; it is reused and
  -- extended, unless it already has access policies.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'markups') THEN
    RAISE EXCEPTION 'public.markups already has policies; review them before applying';
  END IF;
END
$preflight$;

DO $types$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'markup_kind') THEN
    CREATE TYPE public.markup_kind AS ENUM ('Freehand', 'Shape', 'Text');
  END IF;
END
$types$;

CREATE TABLE IF NOT EXISTS public.markups (
  markup_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.users (user_id) ON DELETE RESTRICT,
  kind public.markup_kind NOT NULL DEFAULT 'Freehand',
  layer_name varchar(60) NOT NULL DEFAULT 'Default' CHECK (pg_catalog.btrim(layer_name) <> ''),
  geometry jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(geometry) = 'object' AND pg_catalog.pg_column_size(geometry) <= 65536),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Markups now belong to a drawing revision and page. In the SDD table they hung
-- off a ticket; that link becomes optional and existing rows take the ticket's
-- revision and page.
ALTER TABLE public.markups ADD COLUMN IF NOT EXISTS revision_id uuid REFERENCES public.drawing_revisions (revision_id) ON DELETE RESTRICT;
ALTER TABLE public.markups ADD COLUMN IF NOT EXISTS page_no integer;
ALTER TABLE public.markups ALTER COLUMN kind SET DEFAULT 'Freehand';
DO $markup_columns$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = 'public.markups'::regclass AND attname = 'ticket_id' AND NOT attisdropped) THEN
    EXECUTE 'ALTER TABLE public.markups ALTER COLUMN ticket_id DROP NOT NULL';
    EXECUTE 'UPDATE public.markups m SET revision_id = t.revision_id, page_no = t.page_no FROM public.tickets t
      WHERE t.ticket_id = m.ticket_id AND (m.revision_id IS NULL OR m.page_no IS NULL)';
  END IF;
END
$markup_columns$;
ALTER TABLE public.markups ALTER COLUMN revision_id SET NOT NULL;
ALTER TABLE public.markups ALTER COLUMN page_no SET NOT NULL;
ALTER TABLE public.markups ADD CONSTRAINT markups_page_no_check CHECK (page_no >= 1);
CREATE INDEX IF NOT EXISTS markups_page_idx ON public.markups (revision_id, page_no);
CREATE INDEX IF NOT EXISTS markups_author_idx ON public.markups (author_id);
ALTER TABLE public.markups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.markups FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.markups TO authenticated;
GRANT INSERT (revision_id, page_no, author_id, kind, layer_name, geometry) ON public.markups TO authenticated;

-- Project of a revision, for policies that must not query the row itself.
CREATE FUNCTION sitesync_app.revision_project(revision uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$ SELECT d.project_id FROM public.drawing_revisions r JOIN public.drawings d ON d.drawing_id = r.drawing_id WHERE r.revision_id = revision $fn$;
CREATE FUNCTION sitesync_app.revision_page_count(revision uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$ SELECT r.page_count FROM public.drawing_revisions r WHERE r.revision_id = revision $fn$;

CREATE POLICY p5_markups_read ON public.markups FOR SELECT TO authenticated
  USING (sitesync_authz.has_project(sitesync_app.revision_project(revision_id)));
CREATE POLICY p5_markups_create ON public.markups FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (SELECT auth.uid()) AND (SELECT sitesync_authz.current_role_name()) IS NOT NULL
    AND sitesync_app.can_write_project(sitesync_app.revision_project(revision_id))
    AND page_no <= sitesync_app.revision_page_count(revision_id)
  );
CREATE POLICY p5_markups_delete ON public.markups FOR DELETE TO authenticated
  USING (
    sitesync_app.can_write_project(sitesync_app.revision_project(revision_id))
    AND (author_id = (SELECT auth.uid()) OR (SELECT sitesync_app.is_manager()))
  );

REVOKE ALL ON FUNCTION sitesync_app.revision_project(uuid), sitesync_app.revision_page_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sitesync_app.revision_project(uuid), sitesync_app.revision_page_count(uuid) TO authenticated;

COMMIT;
