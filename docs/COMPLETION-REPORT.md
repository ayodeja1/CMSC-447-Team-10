# SiteSync completion report (feature/full-app)

All eight phases are built and committed on the local branch `feature/full-app`
(one commit per phase on top of a baseline commit of the original code). Nothing
was pushed and nothing was run against the live Supabase project.

## What was built

| Phase | Delivered |
|---|---|
| 1 Routing and shell | React Router; sidebar (project switcher, role-filtered links, unread badge, user card with sign-out); top bar (breadcrumb, theme toggle); guards to /signin, /pending and a 403 page; 404 page; every requested route |
| 2 Accounts | Full-page sign-in, sign-up, forgot/reset password (Supabase recovery links), Pending page that redirects on approval, Settings (display name, password, theme, sign-out) |
| 3 Admin (S9) | Approve/deny, change roles, deactivate users; create/archive/restore projects; add/remove members; read-only audit log written by triggers |
| 4 Projects and sheets | Project list; sheets grouped by discipline; PM/Admin add sheets and upload drawings to a private bucket (type, size and content checks in browser, API and bucket); revision row only after the file is stored; signed URLs |
| 5 Workspace and markups | Viewer at /projects/:id/sheets/:sheetId loading from Storage; revision selector; saved freehand markups per revision and page; layers with visibility toggles; anchored pins; Local preview removed |
| 6 Tickets | Four-step lifecycle; assignment and due dates (BR-07 enforced); overdue badge in the project time zone; comments; status history; All tickets with filters and inline actions; My Tasks; media gallery with server thumbnails |
| 7 Reports and more | PDF punch list export (PDFKit), stored and downloaded, handling empty results; project documents; trigger-based notifications; Help |
| 8 Seed and docs | Seed fills every feature and is idempotent; SETUP, README, test-accounts checklist, DECISIONS, TODO-FOR-HUMAN |

## Test and build results (final run)

| Package | Tests | Build |
|---|---|---|
| database | 55 passed, 0 failed (RLS, triggers, Storage policies, seed) | 9 migrations apply; 7 roll back and reapply cleanly |
| backend | 58 passed, 0 failed (every endpoint, including wrong-role denials) | `tsc --noEmit` clean |
| frontend | 30 passed, 0 failed (guards, validation, markups, tickets) | Vite build succeeds |

The tests use fakes (in-memory gateway, a mock Supabase HTTP server, local
PGlite). The app has **not** been exercised end to end against a real Supabase
project or clicked through in a browser; use the checklist in
`docs/test-accounts.md` for that.

## Migrations to run (in order, SQL Editor, as owner)

1. `20261026_scrum14_ticket_permissions.sql` (already applied to the shared project)
2. `20261027_scrum57_plan_member_removal.sql`
3. `20261120_scrum63_signup_profiles.sql`
4. `20261122_p2_profile_self_update.sql`
5. `20261123_p3_admin.sql`
6. `20261124_p4_sheets_storage.sql`
7. `20261125_p5_markups.sql`
8. `20261126_p6_tickets.sql`
9. `20261127_p7_documents_notifications.sql`

Then run `database/seed/test-project.sql` and upload the seed drawings
(`npm --prefix backend run seed:drawings`). Set `TICKET_AUTHORIZATION_READY=true`.

## Stubbed or simplified

- **Report drawing excerpt:** the PDF lists each ticket's sheet, page and pin
  coordinates and includes up to three photo thumbnails, but not the drawing
  crop with the pin, which would need server-side PDF rendering.
- **Report retention:** reports are stored but not deleted after 30 days.
- **HEIC thumbnails:** they depend on the server's image library and fall back to
  a placeholder.
- **Media and documents** cannot be edited. Media cannot be deleted; documents
  can be deleted by managers.
- **No realtime:** the notification badge polls once a minute.
- **Description is required** (SDD schema) although UIDD DV-08 calls it optional.

## Needs a person (docs/TODO-FOR-HUMAN.md)

1. Apply the migrations above.
2. Add the `/signin` and `/reset-password` redirect URLs in Supabase Auth.
3. Email template check; optional "Secure password change" note.
4. Report retention job (30 days).
5. HEIC thumbnail support on the server, if wanted.
