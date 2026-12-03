-- Restores the required, non-blank description. Tickets saved without one get
-- the placeholder "No description" so the original check can be re-added.
BEGIN;
ALTER TABLE public.tickets DROP CONSTRAINT tickets_description_trimmed_check;
UPDATE public.tickets SET description = 'No description' WHERE pg_catalog.btrim(description) = '';
ALTER TABLE public.tickets ALTER COLUMN description DROP DEFAULT;
ALTER TABLE public.tickets ADD CONSTRAINT tickets_description_check CHECK (pg_catalog.btrim(description::text) <> '');
COMMIT;
