# Implementation decisions (feature/full-app)

Each entry records an ambiguous choice and the source it follows: the SDD
(System Design Document v1.2), the UI Design Document v2 (UIDD), or existing
repository docs. Newest phase last.

## General

- **Repository.** The working copy had no `.git` folder. A local repository was
  created with a baseline commit of the existing code on `main`, and all work is
  on `feature/full-app`. Nothing is pushed.
- **Data access keeps the user's token, not a service-role key.** The SDD's
  `SUPABASE_SERVICE_ROLE_KEY` conflicts with the repository rule "never put a
  service-role or secret key in code" and the existing design (backend uses the
  publishable key plus the signed-in user's JWT, so Row Level Security applies to
  every query). Every permission is checked twice: in the Express route and in
  RLS policies.
- **Roles.** Global role on `users.role_id`: Admin, Project Manager, Contractor,
  plus the no-access states Pending (new sign-ups) and Denied. Project content
  still requires project membership, including for Admins (existing SCRUM-14
  rule). Admin *management* actions (users, projects, memberships, audit) are
  global, matching SDD FR-03/FR-05.
- **Status names.** The API keeps the existing keys (`open`, `in_progress`,
  `ready_for_review`, `closed`); the UI shows the UIDD/SDD labels Open, In
  Progress, Review, Complete, which are also the database enum values.

## Phase 1 – Routing and shell

- React Router v6 (`react-router-dom@6.28`). Route guards are pure functions in
  `frontend/src/routing.js` (unit tested) wrapped by `RequireAuth`.
- Pending, Denied, inactive and unprovisioned accounts all go to `/pending`, which
  explains the specific state.
- Contractors land on `/my-tasks`; Admins and Project Managers land on `/projects`.
- The sidebar Tickets link is shown to Project Managers and Admins only (the
  Tickets page is PM/Admin per the brief); My Tasks only to Contractors.
- The database package had no build step; `npm run build` there now applies all
  migrations to a fresh local PGlite database, rolls back the reversible ones and
  reapplies them.

## Phase 2 – Accounts

- **Backend structure.** `app.ts` now only composes route modules
  (`src/routes/*.ts`) that share helpers from `src/http.ts`. The authenticated
  "actor" is now *global role + project memberships* (was: a role per drawing
  revision), which the project-based pages need. The SCRUM-57 plan-member routes
  were removed; Admin member management replaces them in Phase 3.
- **Password reset** uses Supabase `resetPasswordForEmail` with
  `redirectTo=<CLIENT_ORIGIN>/reset-password`. The page reads the recovery token
  from the URL fragment, removes it from the address bar immediately, and posts it
  with the new password to `POST /api/password/reset`, which calls Supabase Auth
  `PUT /auth/v1/user` with that token. The browser never stores Supabase tokens.
- **Forgot password** always answers `{ sent: true }` so the response does not
  reveal which emails have accounts; it is same-origin only and rate limited.
- **Change password** (Settings) uses the same Auth call with the session token.
  If the Supabase project enables "Secure password change", Supabase may demand
  re-authentication; the app then asks the user to sign in again.
- **Display name** is the only profile field users can edit. Migration
  `20261122_p2_profile_self_update.sql` grants `UPDATE (display_name)` on the
  caller's own row only; email changes are left to Admins (Supabase dashboard).
- **Description is required.** UIDD DV-08 calls the ticket description optional,
  but the SDD schema and the live table require a non-blank description. The
  schema wins; the form shows "Enter a ticket description." when it is empty.
- **Validation messages** live in `frontend/src/validation.js`, keyed to the UIDD
  Section 4 IDs; the backend returns the same wording for the same failures.
- Confirmation emails from sign-up now return to `/signin` (sign in, then the
  Pending page shows the approval status).

## Phase 3 – Admin (S9)

- **Approve/deny** = set the role. Approve assigns Admin, Project Manager or
  Contractor; Deny assigns the Denied role. Both use
  `PATCH /api/admin/users/:id/role`. Admins can also deactivate/reactivate users
  (SDD `USER_DEACTIVATED`).
- **Admins cannot change their own role, deactivate themselves or remove their
  own project membership** (UIDD S9 text and SCRUM-57 precedent).
- **Admin user directory** comes from `public.admin_list_users()`, a reviewed
  `SECURITY DEFINER` function that raises unless the caller is an Admin. It
  returns emails; granting `users.email` instead would have exposed every
  colleague's email to all members.
- **Role changes are protected by a trigger as well as RLS**, because Postgres
  policies are per row: the Phase 2 self-rename policy would otherwise let a user
  update their own `role_id` once that column is granted.
- **Audit records are written by database triggers** (`security_audit`), not by
  the API, so they cannot be skipped. Owner maintenance in the SQL Editor (no
  signed-in user) is not audited. `detail` holds "old -> new" role names or the
  member's user id. Extra actions beyond the SDD list: `USER_REACTIVATED`,
  `PROJECT_RESTORED`, `MEMBER_REMOVED`.
- **New projects:** the creating Admin and the chosen Project Manager are added
  as members automatically, so the project is usable immediately. The manager
  must be an active Project Manager (SDD projects.manager_id), and the time zone
  must be a valid IANA zone.
- Only approved, active users (Admin/PM/Contractor) can be added to a project;
  archived projects cannot gain members.
- The SCRUM-57 "Plan Collaborators" dialog was replaced by the Admin page.

## Phase 4 – Projects and sheets

- **Sheet = drawing.** The existing `drawings` table gains `discipline`
  (Architectural, Structural, Mechanical, Electrical, Plumbing, Civil, Landscape,
  General — default General) and `sheet_number` (unique per project when set).
  The brief mentions "the database's discipline field"; none existed, so the
  migration adds it.
- **Upload API:** `POST /api/drawings?sheetId=…` with the file as the raw request
  body (`Content-Type` = file type, `X-File-Name` = original name). This streams
  into memory and on to Storage without a multipart dependency. Limits: PDF, PNG
  or JPEG, 1 byte–50 MB, checked in the browser, by the API (including content
  sniffing so a renamed file is rejected), and by the bucket settings.
- **Store first, then insert (BR-10)** is enforced three ways: the API uploads
  before inserting; the revision RLS policy requires the Storage object to exist;
  and if the insert fails the API deletes the just-uploaded object (allowed only
  while no revision references it).
- **Revision numbers** are assigned by a database trigger (max + 1, serialised
  per drawing), not by the client.
- **Object paths** follow SDD 3.2 with a random suffix:
  `drawings/{project_id}/{drawing_id}/rev-{n}-{uuid}.{ext}`. Storage policies read
  the project and drawing ids from the path.
- **PDF page count** is read on the server with `pdf-lib`; images count as one
  page.
- **Signed URLs** last 15 minutes (SDD 3.2, `SIGNED_URL_TTL_SECONDS=900`).
- **RETURNING fix:** the SCRUM-14 revision read policy looked the row up by id,
  which cannot see a row being inserted, so `INSERT … RETURNING` failed. Phase 4
  adds an equivalent policy based on the parent drawing's project.
- The revision *selector* is in the drawing workspace (Phase 5).

## Phase 5 – Workspace and markups

- **Local preview mode was removed** (not hidden behind a flag). Its in-tab
  ticket reducer, role picker and localStorage markups are gone; every ticket and
  markup now comes from the server. The sample SVG drawing went with it.
- **Markups belong to a revision and page** (`markups.revision_id`, `page_no`),
  as the brief asks, rather than to a ticket as in the SDD table. Geometry is
  `{ points: [[x, y], …] }` in normalized page coordinates, at most 2,000 points
  (long strokes are thinned in the browser), each markup ≤ 64 KB.
- **Who can mark up:** any approved project member, including Contractors
  (FR-23 has no role restriction). Authors delete their own markups; Project
  Managers and Admins can delete anyone's. Markups cannot be edited, only
  removed and redrawn.
- **Undo/redo** works on the signed-in user's own changes in this session and is
  saved immediately: undoing a stroke deletes it on the server; redo re-creates
  it. "Clear" removes only *your* markups on the current page, after a
  confirmation, and can be undone.
- **Layers (FR-24):** every markup has a layer name (default "Default"; users can
  name new layers up to 60 characters). Visibility toggles are per viewer and
  are not saved.
- **Only the latest revision is editable.** Older revisions open read-only so
  pins and markups stay attached to the drawing version they describe (BR-04).
- **Pins stay anchored** because positions are fractions of the page and the
  pin is counter-scaled by 1/zoom (unchanged from the prototype).
- The drawing file is loaded through the 15-minute signed URL; if it expires
  while open, reloading the page fetches a new one.

## Phase 6 – Tickets

- **Assignment (FR-14, BR-07):** only Project Managers and Admins set the
  assignee and due date, at creation or later. The assignee must be an active
  Contractor who is a member of the ticket's project — checked by the API and by
  a database trigger. The SCRUM-14 ticket guard was replaced so managers may
  change `assignee_id`/`due_date`; Contractors still may not (rollback restores
  the original guard).
- **Overdue (BR-08)** = not Complete and due date before *today in the
  project's time zone*. One shared function (`shared/ticketPolicy.mjs`) is used
  by the API filters and the UI badges.
- **Status history (FR-17)** is written by a database trigger in the same
  transaction as the ticket change (creation and every status change). Users can
  read but never write `ticket_activity`.
- **All tickets page** filters by status, contractor (including "Unassigned"),
  sheet and overdue on the server; filters live in the URL so a filtered view can
  be bookmarked. Rows have inline status and assignee controls.
- **My Tasks** shows tickets assigned to the signed-in Contractor across all
  their projects, sorted by due date (undated last), defaulting to "not complete".
  Only Contractors use it; managers use All tickets.
- **Media (S8):** photos ≤ 10 MB (JPEG, PNG, HEIC) and videos ≤ 100 MB (MP4,
  MOV), uploaded by the assigned Contractor or any Project Manager/Admin on an
  active project. The API checks type, size and file signature; the bucket has
  the same limits. Photos get a 320 px JPEG thumbnail made on the server with
  `sharp`; if the server's image library cannot decode a HEIC photo it is stored
  without a thumbnail and shown as a placeholder (browsers other than Safari
  cannot display HEIC, so the viewer offers a download instead). Media is
  append-only evidence: there is no delete in this release.
- **Managers can read project memberships and role names** (new policies) so they
  can list Contractors for assignment; Contractors still see only their own.

## Phase 7 – Reports, documents, notifications, help

- **Export report (S10)** is a panel on the All tickets page (the brief's route
  list has no report route; UIDD opens S10 "from the workspace" for PMs/Admins).
  It previews matching tickets in the browser and posts the same filters to
  `POST /api/projects/:id/reports`, which builds the PDF with PDFKit using the
  SDD 3.2 layout (header, filters, summary, one block per ticket, up to three
  photo thumbnails, page numbers). The drawing-excerpt image from the SDD mock-up
  is omitted: it would need server-side PDF rasterisation.
- **Empty results** produce a PDF whose body says "No tickets match the selected
  filters" (FR-28). Reports are limited to 300 tickets; larger selections get a
  clear 413 message asking to narrow the filters.
- **Storing reports:** each PDF is saved to `reports/{project}/{stamp}_{id}.pdf`.
  If saving the copy fails the download still succeeds and the response header
  `X-Report-Stored: false` records it. The SDD's 30-day retention needs a
  scheduled job or Storage lifecycle rule (see TODO-FOR-HUMAN).
- **Documents** follow the drawing rules: everyone on the project can list and
  download; Project Managers and Admins upload and delete on active projects.
  Allowed: PDF, PNG, JPEG, Word (.docx), Excel (.xlsx), CSV and plain text, up to
  50 MB, with content checks.
- **Notifications are created by database triggers**, so every path that
  changes data notifies consistently: ticket assigned to you, status changes on
  tickets you are assigned to or created, new comments on those tickets, and
  "account approved" when a Pending/Denied account gets a real role. People are
  never notified about their own actions. Users can only read and mark their
  own notifications. The sidebar badge polls the unread count every minute.
- **Help** is a static page describing each role's tasks, the workspace tools,
  file limits and keyboard use.

## Phase 8 – Seed and docs

- The seed renames the test project to **Harbor House** (UIDD mock-ups) and uses
  fixed IDs so re-runs reset rather than duplicate. Drawing files cannot be
  created from SQL, so the seed prints the Storage paths and
  `npm --prefix backend run seed:drawings` uploads the fixture PDF using the
  Admin's own sign-in and the publishable key (no secret key).
- Notifications and status history in the seed come from the same triggers the
  app uses; re-running after testers change a ticket's status or assignee adds
  notifications for those changes, by design.

## Go-live tasks (pre-live audit and SCRUM-104 to SCRUM-107)

- **Audit commit key.** The pre-live audit has no Jira ticket of its own; it is
  committed under SCRUM-104 (deployment), the ticket it unblocks.
- **One origin.** `CLIENT_ORIGIN` is normalized to a bare origin. Sign-up
  confirmation and reset links are always built from it rather than from the raw
  environment variable.
- **SCRUM-57 is re-runnable** (drop-if-exists and recreate), because whether it
  already ran on the shared project is unknown. Other migrations keep their
  refuse-if-present preflights.
- **Ticket description is optional (UIDD DV-08).** The SDD schema had required
  it, which Phase 2 followed. The final decision follows the UI document:
  migration `20261129_p9` drops the non-blank check, stores "no description"
  as `''`, and refuses untrimmed values. The API accepts a blank or missing
  description; the form labels it "(optional)"; the ticket page shows
  "No description." The rollback fills blanks with "No description".
- **Report retention** uses the Storage API, not SQL. On current Supabase
  projects, deleting `storage.objects` rows in SQL is blocked or leaves the file
  behind, so a pure pg_cron job is not reliable without a service key, which the
  repository rules forbid. Migration `20261130_p10` adds the Admin-only
  `expired_reports()` function and lets Admins delete only expired reports.
  `npm run cleanup:reports` (Admin sign-in, publishable key) removes them, and
  `.github/workflows/report-retention.yml` runs it daily once secrets are set.
  The retention period can be lengthened but never set below 30 days.
- **Commit key for the known-gap fixes.** These have no Jira ticket of their own;
  the commit names the requirement IDs (DV-08, SDD 3.2) instead.
- **Deployment (SCRUM-104): one Render service.** Express serves `frontend/dist`
  (when `STATIC_DIR` is set) next to `/api`, so the app has one origin with no
  CORS, and the `SameSite=Strict` cookie and the Origin check still work. This
  was chosen over Vercel plus Render because a Vercel rewrite proxies every
  upload, and the app accepts 50 MB drawings and 100 MB videos.
  `frontend/vercel.json` remains as an option, documented with its caveat.
