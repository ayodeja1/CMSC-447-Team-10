-- UIDD DV-08: the ticket description is optional (up to 4,000 characters).
-- The live SDD table required a non-blank description; blank now means "none"
-- and is stored as ''. NOT NULL stays, so readers never see NULL.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND policyname = 'p8_memberships_read_self') THEN
    RAISE EXCEPTION 'Apply 20261128_p8_rls_review.sql first';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = 'public.tickets'::regclass AND conname = 'tickets_description_trimmed_check') THEN
    RAISE EXCEPTION 'Description is already optional; review migration history';
  END IF;
END
$preflight$;

ALTER TABLE public.tickets DROP CONSTRAINT IF EXISTS tickets_description_check;
ALTER TABLE public.tickets ALTER COLUMN description SET DEFAULT '';
-- The API trims; this keeps "   " from being stored as a description.
ALTER TABLE public.tickets ADD CONSTRAINT tickets_description_trimmed_check CHECK (description = pg_catalog.btrim(description));

COMMIT;
