# Updates for the final SRS and SDD (SCRUM-107)

This file lists every change the final **SRS** and **SDD (v1.2)** need so that
they describe the system as built on `feature/full-app`. Each item names the
section it belongs to, says what changed, and gives replacement text you can
paste in.

> The SRS and SDD files are not in this repository. Section names follow the
> IDs the code cites (FR-xx, BR-xx, DV-xx, SDD 3.1/3.2). Match them to your
> document's numbering when pasting.

## Checklist

| # | Document → section | Change |
|---|---|---|
| 1 | SRS user classes; SDD security model | Add the **Pending** and **Denied** account states; Admin needs membership for project content |
| 2 | SRS FR-01–FR-06 (accounts and admin) | Self sign-up with approval, deactivation, audit actions |
| 3 | SRS UI and SDD screen list | New screens and routes |
| 4 | SDD 3.1 data model | New tables: `documents`, `notifications`. Changed tables: `roles`, `drawings`, `markups`, `media`, `security_audit`, `tickets` |
| 5 | SDD 3.2 file storage | Four private buckets, object paths, limits, retention |
| 6 | SDD API section | Endpoint list (cookie session, not bearer tokens in the browser) |
| 7 | SRS FR-14, FR-17, FR-23, FR-24, FR-27, FR-28 | Behaviour as built |
| 8 | UIDD / SRS validation table | DV-08 optional description; file limits; password limits |
| 9 | SRS business rules | BR-02, BR-03, BR-07, BR-08 and BR-10 enforcement |
| 10 | SDD architecture and deployment | No service-role key; session design; single-origin Render deploy; CI |
| 11 | SRS non-functional requirements | Rate limits, session lifetime, sizes |
| 12 | SRS scope | Removed or deferred items |
| 13 | SDD testing | Test strategy and counts |

---

## 1. Roles and account states

**Replace the user-classes paragraph with:**

> SiteSync has three roles: **Admin**, **Project Manager** and **Contractor**.
> Two more account states hold no permissions: **Pending** (every new sign-up)
> and **Denied** (rejected by an Admin). An Admin can also deactivate any
> account, which removes all access until it is reactivated. Pending, Denied and
> deactivated users can sign in only to see the status page (`/pending`). They
> can read their own profile and notifications and change their display name.
>
> Access to project content (sheets, drawings, tickets, markups, media,
> documents and reports) requires **membership of that project, for every
> role including Admin**. Admin *management* functions (users, roles, projects,
> memberships and the audit log) are global.

## 2. Accounts and administration (FR-01 to FR-06)

**FR-01 Sign-up (replace):**

> A visitor creates an account with an email address, display name (1–80
> characters) and password (8–72 characters, entered twice). A database trigger
> creates the profile with the role **Pending**; sign-up data can never choose
> a role. If email confirmation is enabled, the user must open the emailed link
> (which returns to `/signin`) before signing in. A duplicate email is refused
> with "An account with this email already exists."

**FR-02 Sign-in, sign-out and password reset (replace):**

> Users sign in with their email and password. The server keeps the Supabase
> access token and gives the browser only an opaque, HttpOnly session cookie.
> "Forgot password" always answers "Check your email", so it does not reveal
> which emails have accounts. The emailed link opens `/reset-password`, which
> sets a new password. Signed-in users can change their password and display
> name in Settings.

**FR-03/FR-05 Administration (replace):**

> An Admin approves a Pending user by assigning Admin, Project Manager or
> Contractor, or rejects them by assigning Denied. An Admin can change any other
> user's role and deactivate or reactivate users, but cannot change their own
> role, deactivate themselves or remove their own membership. An Admin creates
> projects (name 1–120 characters, an IANA time zone, and an active Project
> Manager), archives and restores them, and adds or removes members. Only
> approved, active users can be added, and only to active projects. The creating
> Admin and the named manager join a new project automatically.

**FR-06 Audit (replace):**

> Database triggers record role changes (`ROLE_ASSIGNED`, with "old -> new"),
> `USER_DEACTIVATED`, `USER_REACTIVATED`, `PROJECT_CREATED`, `PROJECT_ARCHIVED`,
> `PROJECT_RESTORED`, `MEMBER_ADDED` and `MEMBER_REMOVED` in `security_audit`,
> so the API cannot skip them. Only Admins can read the log, and nobody can
> edit or delete it.

**FR-04 (add, if not already present):**

> Pending, Denied and deactivated accounts have no access to any project data.
> The Pending page checks for approval and moves the user to their home page
> when approved. An "account approved" notification is created.

## 3. Screens and routes

**Add this table to the UI section:**

| Route | Screen | Who |
|---|---|---|
| `/signin`, `/signup`, `/forgot-password`, `/reset-password` | Account pages | Everyone |
| `/pending` | Waiting for approval / access denied / deactivated | Pending, Denied, inactive |
| `/projects` | Project list | Approved users (home for Admin and PM) |
| `/projects/:id/sheets` | Sheets grouped by discipline; add sheet or upload revision (PM, Admin) | Members |
| `/projects/:id/sheets/:sheetId` | Drawing workspace: viewer, pins, markups, layers, revision selector | Members |
| `/projects/:id/tickets` | All tickets with filters, inline edits, **Export report** (S10) | PM, Admin |
| `/projects/:id/tickets/:ticketId` | Ticket detail: status, assignment, due date, comments, history, media gallery (S8) | Members who can see the ticket |
| `/projects/:id/documents` | Project documents | Members (upload and delete: PM, Admin) |
| `/my-tasks` | Tickets assigned to me, by due date | Contractor (their home page) |
| `/notifications` | In-app notifications | Every signed-in user |
| `/settings` | Display name, password, theme, sign-out | Every signed-in user |
| `/help` | Role guide, tools, file limits, keyboard use | Every signed-in user |
| `/admin` | S9: approvals, users, projects and members, audit log | Admin |
| any other path | 404 page; the 403 page for the wrong role | — |

## 4. Data model (SDD 3.1)

**New tables (add):**

- **`documents`** (`document_id` PK, `project_id` FK, `file_name` ≤255,
  `storage_key` unique, `mime_type`, `size_bytes` 1 B–50 MB, `uploaded_by` FK,
  `created_at`). Project files other than drawings.
- **`notifications`** (`notification_id` PK, `user_id` FK, `kind` ∈
  {`ticket_assigned`, `status_changed`, `comment_added`, `account_approved`},
  `project_id` FK null, `ticket_id` FK null, `message` ≤300, `read_at` null,
  `created_at`). Written only by triggers; users can read and mark only their own.

**Changed tables (replace each definition with):**

- **`roles.name`** ∈ {Admin, Project Manager, Contractor, **Pending**, **Denied**}.
- **`drawings`**: add `discipline` ∈ {Architectural, Structural, Mechanical,
  Electrical, Plumbing, Civil, Landscape, General} (default General) and
  `sheet_number` ≤20 (unique per project when set). One drawing = one *sheet*.
- **`drawing_revisions.revision_no`** is assigned by a trigger (max + 1 per
  drawing). A row can be inserted only after its file exists in Storage.
- **`tickets.description`** is **optional**: `varchar(4000) NOT NULL DEFAULT ''`,
  stored trimmed. `assignee_id` and `due_date` are set by PMs and Admins only.
- **`markups`** belong to a **drawing revision and page** (`revision_id` FK,
  `page_no`), not a ticket (`ticket_id` is now nullable and unused). `kind`
  defaults to Freehand, `layer_name` ≤60 (default "Default"), and `geometry` is
  `{ "points": [[x, y], …] }` in normalized page coordinates, at most 2,000
  points and 64 KB.
- **`media`**: add `thumbnail_key` (server-made 320 px JPEG). MIME types are
  `image/jpeg`, `image/png`, `image/heic`, `image/heif`, `video/mp4` and
  `video/quicktime`. Photos are ≤10 MB, videos ≤100 MB. Append-only.
- **`ticket_activity`**: status history written by a trigger on create and on
  every status change; users cannot write it.
- **`security_audit`**: add `detail varchar(200)`; actions as listed in §2.

**Private schemas (add):** `sitesync_authz`, `sitesync_app` and
`sitesync_provisioning` hold the permission helper functions and triggers. They
are not exposed through the Data API. `public.admin_list_users()` and
`public.expired_reports()` are Admin-only RPCs.

## 5. File storage (SDD 3.2)

**Replace the storage section with:**

| Bucket (all private) | Object path | Types | Max | Who writes |
|---|---|---|---|---|
| `drawings` | `{project_id}/{drawing_id}/rev-{n}-{uuid}.{ext}` | PDF, PNG, JPEG | 50 MB | PM, Admin |
| `media` | `{project_id}/{ticket_id}/{media_id}.{ext}`, plus `{media_id}_thumb.jpg` | JPEG, PNG, HEIC/HEIF, MP4, MOV | 10 MB photo / 100 MB video | Assigned Contractor, PM, Admin |
| `documents` | `{project_id}/{document_id}.{ext}` | PDF, PNG, JPEG, DOCX, XLSX, CSV, TXT | 50 MB | PM, Admin |
| `reports` | `{project_id}/{yyyyMMdd-HHmmss}_{report_id}.pdf` | PDF | 50 MB | PM, Admin |

> Files are read through signed URLs that expire after 15 minutes. Storage
> policies read the project (and ticket or drawing) ids from the object path.
> Type and size are checked three times: in the browser, by the API (including
> the file's signature bytes) and by the bucket. Files are stored before their
> database row; a failed insert removes the file. Reports are kept **30 days**:
> a daily job signs in as an Admin, lists expired reports with
> `expired_reports()` and deletes them through the Storage API.

## 6. API (SDD interface section)

**Replace the endpoint list with:** (all under `/api`; JSON unless noted)

| Method and path | Purpose | Roles |
|---|---|---|
| POST `/signup` · POST `/session` · DELETE `/session` | Sign up, sign in, sign out | Public (same-origin) |
| GET `/me` · PATCH `/me` · POST `/me/password` | Status/profile, rename, change password | Any signed-in user |
| POST `/password/forgot` · POST `/password/reset` | Reset email, set new password | Public |
| GET `/projects` · GET `/projects/:id` | My projects | Approved |
| GET/POST `/projects/:id/sheets` · GET `/sheets/:sheetId` | Sheets | Members (create: PM, Admin) |
| POST `/drawings?sheetId=` (raw body) · GET `/revisions/:id/file` | Upload revision; signed URL | PM, Admin / members |
| GET `/revisions/:revision/tickets` · POST `/tickets` · GET/PATCH `/tickets/:id` · POST `/tickets/:id/comments` | Tickets | By role (BR-03, BR-07) |
| GET `/projects/:id/tickets` · GET `/projects/:id/contractors` | All tickets (filters), assignable contractors | PM, Admin |
| GET `/my-tasks` | My assigned tickets | Contractor |
| GET/POST `/revisions/:id/markups` · DELETE `/markups/:id` | Markups | Members |
| GET/POST `/tickets/:id/media` · GET `/media/:id/url` | Media | Who can see the ticket |
| GET/POST `/projects/:id/documents` · GET `/documents/:id/url` · DELETE `/documents/:id` | Documents | Members (write: PM, Admin) |
| POST `/projects/:id/reports` | PDF punch list (application/pdf) | PM, Admin |
| GET `/notifications` · GET `/notifications/unread-count` · POST `/notifications/read` | Notifications | Any signed-in user |
| GET/PATCH `/admin/users…` · GET/POST/PATCH `/admin/projects…` · GET/POST/DELETE `/admin/projects/:id/members…` · GET `/admin/audit` | Administration | Admin |
| GET `/health` (outside `/api`) | Health check | Public |

## 7. Functional requirements as built

- **FR-14 Assignment (replace):** "A Project Manager or Admin may assign a
  ticket, at creation or later, to an active Contractor who is a member of the
  ticket's project, and may set or clear a due date. Contractors cannot change
  the assignee or due date."
- **FR-17 Status history (replace):** "Creating a ticket and every status change
  add a history entry (actor, old status, new status, time) in the same
  database transaction. History cannot be edited."
- **FR-23 Markup (replace):** "Any approved project member can draw freehand
  markups on the latest revision of a sheet. Markups are saved per revision
  and page. Authors delete their own; PMs and Admins delete any. Older
  revisions are read-only. Undo and redo apply to the user's own changes in the
  session."
- **FR-24 Layers (replace):** "Every markup has a layer name. Users can create
  named layers and hide or show each layer; visibility is per viewer and not
  saved."
- **FR-27 Report export (replace):** "PMs and Admins export a PDF punch list for
  the current filters (status, contractor, sheet, overdue). It has a header,
  the filters, a summary, one block per ticket and up to three photo
  thumbnails. Each export is stored for 30 days and downloaded. Up to 300
  tickets per report." *(The drawing excerpt image in the SDD mock-up is not
  included.)*
- **FR-28 Empty report (keep):** the PDF says "No tickets match the selected
  filters".
- **Notifications (new FR):** "Users are notified in the app when a ticket is
  assigned to them, when a ticket they are assigned to or created changes
  status, when one of those tickets gets a comment, and when their account is
  approved. People are never notified about their own actions. The sidebar
  shows the unread count."
- **Documents (new FR):** "Project members list and download project
  documents; PMs and Admins upload and delete them on active projects."

## 8. Validation rules

| ID | Field | Rule (as built) | Message |
|---|---|---|---|
| DV-01 | Email | Valid address, ≤254, stored lower case | "Enter a valid email address." |
| DV-07 | Ticket title | Required, ≤120 | "Enter a ticket title." |
| **DV-08** | **Ticket description** | **Optional**, ≤4,000 | "Description must be 4,000 characters or fewer." |
| DV-10 | Due date | Optional, a real calendar date | — |
| DV-13 | Comment | Required, ≤2,000 | "Enter a comment before posting." |
| DV-14/15 | Display name | Required, ≤80 | "Enter a name of 80 characters or fewer." |
| DV-16/17 | Password | 8–72 characters; the confirmation must match | "Password does not meet the minimum length." |
| DV-21 | Project name | Required, ≤120 | "Enter a project name of 120 characters or fewer." |
| DV-03 | Drawing file | PDF/PNG/JPEG, 1 B–50 MB, content must match the type | "Unsupported file; the current drawing stays open." |
| DV-18 | Photo | JPEG/PNG/HEIC, ≤10 MB | "Upload a JPEG, PNG, or HEIC photo up to 10 MB." |
| DV-19 | Video | MP4/MOV, ≤100 MB | "Upload an MP4 or MOV video up to 100 MB." |
| — | Document | PDF, image, DOCX, XLSX, CSV, TXT, ≤50 MB | "Upload a PDF, image, Word, Excel or text file up to 50 MB." |
| — | Sheet number | ≤20, unique per project | — |
| — | Layer name | 1–60 | — |

## 9. Business rules: enforcement

> **BR-02** (project isolation), **BR-03** (Contractors only see and act on
> assigned tickets and cannot create, assign or complete them), **BR-07**
> (the assignee is an active Contractor on the project) and **BR-10** (the file
> is stored before its record) are enforced twice: in the API, and in Postgres
> Row Level Security policies and triggers, so a direct database call cannot
> bypass them. **BR-08** (overdue = not Complete and the due date is before
> today in the *project's* time zone) uses one shared function in the API
> filters and the UI badges. The full permission matrix is in
> `docs/RLS-REVIEW.md`.

## 10. Architecture and deployment

**Replace the architecture/deployment paragraphs with:**

> The React single-page app talks only to the Express API under `/api`. The API
> calls Supabase with the **publishable key plus the signed-in user's own JWT**,
> so Row Level Security applies to every query. No service-role key is used
> anywhere. (This replaces the SDD's `SUPABASE_SERVICE_ROLE_KEY`.) The browser
> never sees Supabase tokens. It holds an opaque `HttpOnly; Secure;
> SameSite=Strict` session cookie scoped to `/api`, and every cookie-authenticated
> write must carry the app's own `Origin`.
>
> In production a single Render web service serves the built frontend and the
> API from one origin (`render.yaml`). The health check is `GET /health`. GitHub
> Actions runs all tests and builds on every push and boots the production
> bundle. A second workflow runs the daily 30-day report retention job.

## 11. Non-functional requirements (add or replace)

- Sign-in: 10 attempts per IP per 15 minutes. Sign-up: 5. Password-reset
  emails: 5. Password changes: 5 per user.
- Sessions last at most 1 hour (the Supabase access token lifetime). They are
  held in server memory, so a restart signs users out.
- Request limits: JSON 32 KB; uploads 50 MB (drawings, documents) and 100 MB
  (media).
- Signed file URLs: 15 minutes.
- Accessibility: keyboard-operable with a skip link, visible focus, dialogs
  closed with Esc, and light and dark themes.

## 12. Scope changes

- **Removed:** the prototype's "Local preview" mode (in-browser tickets, role
  picker, localStorage markups).
- **Deferred:** RFIs, field reports, submittals; realtime updates (the
  notification badge polls every minute); the drawing excerpt in report PDFs;
  deleting media.
- **Added beyond the SRS:** documents, notifications, the Pending/Denied
  workflow, account deactivation, the audit actions in §2, and report retention.

## 13. Testing (SDD test plan)

> Automated tests run with Node's built-in test runner: **database** (PGlite
> with the live schema plus all migrations: RLS per role, triggers, Storage
> policies, migration safety, rollbacks, the per-role SELECT matrix and schema
> contract checks), **backend** (every endpoint against an in-memory gateway,
> including wrong-role denials, file validation, sessions and CSRF, plus the
> Supabase gateway against a mock HTTP server), and **frontend** (route guards,
> validation, markups, ticket rules). Manual acceptance follows
> `docs/E2E-TEST-SCRIPT.md`, including a two-device persistence test
> (SCRUM-71).
