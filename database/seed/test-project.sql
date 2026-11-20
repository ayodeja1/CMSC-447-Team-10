-- SiteSync demo/test seed. Run BY HAND in the Supabase SQL Editor only, after all
-- migrations in docs/SETUP.md. Never put a service-role or secret key anywhere
-- to run it. See docs/test-accounts.md.
--
-- Fills every feature: the Harbor House project, Architectural and Structural
-- sheets with revisions, tickets in all four statuses (one overdue), comments,
-- markups, status history and notifications (the last two come from triggers).
--
-- Safe to re-run: fixed IDs are upserted, so no duplicate rows are created. A
-- re-run resets the sample tickets, re-applies roles and removes the Pending
-- user from the project. (Re-running after testers changed ticket status or
-- assignment adds fresh notifications for those changes, by design.)
--
-- Drawing FILES cannot be created from SQL. After the first run, upload
-- backend/test/fixtures/sprint2-permission-test.pdf to the two storage paths
-- printed in the report (or run `npm run seed:drawings` in backend/).
--
-- Three statements: input, seed, report. Run the whole file.

-- 1) INPUT: replace the four emails with your test accounts.
CREATE TEMP TABLE IF NOT EXISTS seed_accounts (role_name text PRIMARY KEY, email text NOT NULL, display_name text NOT NULL);
TRUNCATE seed_accounts;
INSERT INTO seed_accounts (role_name, email, display_name) VALUES
  ('Admin',           'z77@umbc.edu',      'Zakari James'),
  ('Project Manager', 'manager.REPLACE-ME@example.com',    'Rukvith Challa'),
  ('Contractor',      'contractor.REPLACE-ME@example.com', 'Jordan Lee'),
  ('Pending',         'pending.REPLACE-ME@example.com',    'Alex Kim');

-- 2) SEED (one DO block: all or nothing).
DO $seed$
DECLARE
  v_project constant uuid := '5e3d0000-0000-4000-8000-000000000101';
  v_a101 constant uuid := '5e3d0000-0000-4000-8000-000000000201';
  v_a201 constant uuid := '5e3d0000-0000-4000-8000-000000000202';
  v_s101 constant uuid := '5e3d0000-0000-4000-8000-000000000203';
  v_rev_a101 constant uuid := '5e3d0000-0000-4000-8000-000000000301';
  v_rev_s101 constant uuid := '5e3d0000-0000-4000-8000-000000000302';
  account record;
  admin_id uuid; manager_id uuid; contractor_id uuid; pending_id uuid;
  today date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Run this in the Supabase SQL Editor as the project owner (postgres)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'notifications') THEN
    RAISE EXCEPTION 'Apply every migration in docs/SETUP.md first (notifications table missing)';
  END IF;
  IF (SELECT count(*) FROM seed_accounts) <> 4 THEN RAISE EXCEPTION 'seed_accounts must list exactly Admin, Project Manager, Contractor and Pending'; END IF;
  IF EXISTS (SELECT 1 FROM seed_accounts WHERE email ILIKE '%REPLACE-ME%') THEN RAISE EXCEPTION 'Replace the placeholder emails in section 1 first'; END IF;
  IF (SELECT count(DISTINCT lower(btrim(email))) FROM seed_accounts) <> 4 THEN RAISE EXCEPTION 'Use four different accounts'; END IF;
  FOR account IN SELECT * FROM seed_accounts ORDER BY role_name LOOP
    IF NOT EXISTS (SELECT 1 FROM public.roles WHERE name = account.role_name) THEN RAISE EXCEPTION 'Role % is missing; apply the migrations', account.role_name; END IF;
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = lower(btrim(account.email))) THEN
      RAISE EXCEPTION 'No Supabase Auth account for % (%). Create it first', account.email, account.role_name;
    END IF;
    IF EXISTS (SELECT 1 FROM public.users p JOIN auth.users a ON lower(a.email) = p.email WHERE p.email = lower(btrim(account.email)) AND p.user_id <> a.id) THEN
      RAISE EXCEPTION 'A profile for % belongs to a different Auth user; fix it by hand', account.email;
    END IF;
  END LOOP;

  -- Profiles (existing display names are kept).
  INSERT INTO public.users (user_id, email, display_name, role_id, is_active)
  SELECT a.id, lower(btrim(s.email)), s.display_name, r.role_id, true
  FROM seed_accounts s JOIN auth.users a ON lower(a.email) = lower(btrim(s.email)) JOIN public.roles r ON r.name = s.role_name
  ON CONFLICT (user_id) DO UPDATE SET role_id = EXCLUDED.role_id, is_active = true, email = EXCLUDED.email;
  SELECT u.user_id INTO admin_id FROM public.users u JOIN seed_accounts s ON u.email = lower(btrim(s.email)) WHERE s.role_name = 'Admin';
  SELECT u.user_id INTO manager_id FROM public.users u JOIN seed_accounts s ON u.email = lower(btrim(s.email)) WHERE s.role_name = 'Project Manager';
  SELECT u.user_id INTO contractor_id FROM public.users u JOIN seed_accounts s ON u.email = lower(btrim(s.email)) WHERE s.role_name = 'Contractor';
  SELECT u.user_id INTO pending_id FROM public.users u JOIN seed_accounts s ON u.email = lower(btrim(s.email)) WHERE s.role_name = 'Pending';

  -- Project and members (not the Pending user).
  INSERT INTO public.projects (project_id, name, manager_id, timezone, archived_at)
  VALUES (v_project, 'Harbor House', manager_id, 'America/New_York', NULL)
  ON CONFLICT (project_id) DO UPDATE SET name = EXCLUDED.name, manager_id = EXCLUDED.manager_id, timezone = EXCLUDED.timezone, archived_at = NULL;
  INSERT INTO public.project_memberships (project_id, user_id) VALUES (v_project, admin_id), (v_project, manager_id), (v_project, contractor_id) ON CONFLICT DO NOTHING;
  DELETE FROM public.project_memberships m WHERE m.project_id = v_project AND m.user_id = pending_id;

  -- Sheets: two Architectural, one Structural (A-201 has no drawing yet on purpose).
  INSERT INTO public.drawings (drawing_id, project_id, title, discipline, sheet_number) VALUES
    (v_a101, v_project, 'Level 01 Floor Plan', 'Architectural', 'A-101'),
    (v_a201, v_project, 'Exterior Elevations', 'Architectural', 'A-201'),
    (v_s101, v_project, 'Foundation Plan', 'Structural', 'S-101')
  ON CONFLICT (drawing_id) DO UPDATE SET project_id = EXCLUDED.project_id, title = EXCLUDED.title, discipline = EXCLUDED.discipline, sheet_number = EXCLUDED.sheet_number;

  -- Revisions match backend/test/fixtures/sprint2-permission-test.pdf (1 page, 2101 bytes).
  INSERT INTO public.drawing_revisions (revision_id, drawing_id, revision_no, storage_key, mime_type, page_count, size_bytes, uploaded_by) VALUES
    (v_rev_a101, v_a101, 1, v_project || '/' || v_a101 || '/rev-1-seed.pdf', 'application/pdf', 1, 2101, manager_id),
    (v_rev_s101, v_s101, 1, v_project || '/' || v_s101 || '/rev-1-seed.pdf', 'application/pdf', 1, 2101, manager_id)
  ON CONFLICT (revision_id) DO UPDATE SET storage_key = EXCLUDED.storage_key, page_count = 1, size_bytes = 2101, mime_type = 'application/pdf', uploaded_by = EXCLUDED.uploaded_by;

  -- Tickets in all four statuses; #402 is overdue (past due, not Complete).
  INSERT INTO public.tickets (ticket_id, revision_id, page_no, x_norm, y_norm, title, description, status, creator_id, assignee_id, due_date) VALUES
    ('5e3d0000-0000-4000-8000-000000000401', v_rev_a101, 1, 0.300000, 0.400000, 'Patch drywall at corridor', 'Hairline crack above door 104. Patch, sand and repaint.', 'Open', manager_id, contractor_id, today + 7),
    ('5e3d0000-0000-4000-8000-000000000402', v_rev_a101, 1, 0.550000, 0.300000, 'Replace cracked tile, Unit 2 bath', 'Two floor tiles cracked near the tub. Match the existing grout colour.', 'In Progress', manager_id, contractor_id, today - 3),
    ('5e3d0000-0000-4000-8000-000000000403', v_rev_a101, 1, 0.700000, 0.600000, 'Seal window frame, north wall', 'Gap at the head of window W-3. Seal and confirm no daylight.', 'Review', manager_id, contractor_id, today + 2),
    ('5e3d0000-0000-4000-8000-000000000404', v_rev_a101, 1, 0.200000, 0.700000, 'Adjust door closer, Room 104', 'Door slams; adjust closer speed.', 'Complete', manager_id, contractor_id, today - 10),
    ('5e3d0000-0000-4000-8000-000000000405', v_rev_a101, 1, 0.800000, 0.250000, 'Touch up paint, stair landing', 'Scuffs on the landing wall. Unassigned on purpose.', 'Open', manager_id, NULL, NULL),
    ('5e3d0000-0000-4000-8000-000000000406', v_rev_s101, 1, 0.450000, 0.500000, 'Grout void at footing F-2', 'Visible void at the base plate. Inspect and regrout.', 'Open', manager_id, contractor_id, today + 14)
  ON CONFLICT (ticket_id) DO UPDATE SET revision_id = EXCLUDED.revision_id, page_no = EXCLUDED.page_no, x_norm = EXCLUDED.x_norm, y_norm = EXCLUDED.y_norm,
    title = EXCLUDED.title, description = EXCLUDED.description, status = EXCLUDED.status, creator_id = EXCLUDED.creator_id,
    assignee_id = EXCLUDED.assignee_id, due_date = EXCLUDED.due_date;

  INSERT INTO public.comments (comment_id, ticket_id, author_id, body) VALUES
    ('5e3d0000-0000-4000-8000-000000000501', '5e3d0000-0000-4000-8000-000000000402', manager_id, 'This one is past due. Can you finish it this week?'),
    ('5e3d0000-0000-4000-8000-000000000502', '5e3d0000-0000-4000-8000-000000000402', contractor_id, 'Waiting on matching tile; installing Thursday.'),
    ('5e3d0000-0000-4000-8000-000000000503', '5e3d0000-0000-4000-8000-000000000403', contractor_id, 'Sealed and checked from inside. Ready for review.')
  ON CONFLICT (comment_id) DO NOTHING;

  INSERT INTO public.markups (markup_id, revision_id, page_no, author_id, layer_name, geometry) VALUES
    ('5e3d0000-0000-4000-8000-000000000601', v_rev_a101, 1, manager_id, 'Default', '{"points":[[0.28,0.38],[0.32,0.38],[0.32,0.42],[0.28,0.42],[0.28,0.38]]}'),
    ('5e3d0000-0000-4000-8000-000000000602', v_rev_a101, 1, manager_id, 'Field notes', '{"points":[[0.5,0.25],[0.55,0.28],[0.6,0.3]]}')
  ON CONFLICT (markup_id) DO UPDATE SET geometry = EXCLUDED.geometry, layer_name = EXCLUDED.layer_name;

  -- A welcome notification with a fixed id (others come from the triggers above).
  INSERT INTO public.notifications (notification_id, user_id, kind, project_id, message) VALUES
    ('5e3d0000-0000-4000-8000-000000000701', contractor_id, 'account_approved', NULL, 'Your account was approved as Contractor. Welcome to SiteSync.')
  ON CONFLICT (notification_id) DO NOTHING;
END
$seed$;

-- 3) REPORT (the result grid).
SELECT item, email, role, id, detail FROM (
  SELECT 1 AS sort, 'account' AS item, u.email, r.name AS role, u.user_id AS id,
    CASE WHEN m.user_id IS NULL THEN 'not a project member' ELSE 'project member' END AS detail
  FROM seed_accounts s JOIN public.users u ON u.email = lower(btrim(s.email))
  LEFT JOIN public.roles r ON r.role_id = u.role_id
  LEFT JOIN public.project_memberships m ON m.user_id = u.user_id AND m.project_id = '5e3d0000-0000-4000-8000-000000000101'
  UNION ALL SELECT 2, 'project', NULL, NULL, project_id, name || ' (' || timezone || ')' FROM public.projects WHERE project_id = '5e3d0000-0000-4000-8000-000000000101'
  UNION ALL SELECT 3, 'sheet', NULL, discipline, drawing_id, sheet_number || ' ' || title FROM public.drawings WHERE project_id = '5e3d0000-0000-4000-8000-000000000101'
  UNION ALL SELECT 4, 'upload this file', NULL, NULL, revision_id, 'drawings/' || storage_key FROM public.drawing_revisions WHERE revision_id IN ('5e3d0000-0000-4000-8000-000000000301','5e3d0000-0000-4000-8000-000000000302')
  UNION ALL SELECT 5, 'ticket', NULL, status::text, ticket_id, title || CASE WHEN status <> 'Complete' AND due_date < (now() AT TIME ZONE 'America/New_York')::date THEN ' [OVERDUE]' ELSE '' END
    FROM public.tickets WHERE ticket_id::text LIKE '5e3d0000-0000-4000-8000-0000000004%'
  UNION ALL SELECT 6, 'counts', NULL, NULL, NULL,
    (SELECT count(*) FROM public.comments WHERE ticket_id::text LIKE '5e3d0000-%') || ' comments, ' ||
    (SELECT count(*) FROM public.markups WHERE revision_id = '5e3d0000-0000-4000-8000-000000000301') || ' markups, ' ||
    (SELECT count(*) FROM public.ticket_activity WHERE ticket_id::text LIKE '5e3d0000-%') || ' history rows, ' ||
    (SELECT count(*) FROM public.notifications n JOIN seed_accounts s ON true JOIN public.users u ON u.email = lower(btrim(s.email)) AND u.user_id = n.user_id) || ' notifications'
) report
ORDER BY sort, role NULLS FIRST, detail;
