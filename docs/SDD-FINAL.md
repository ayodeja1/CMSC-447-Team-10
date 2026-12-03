---
title: SiteSync
subtitle: System Design Document
version: Final Release-Candidate Design - Sprint 3
date: December 3, 2026
team: CMSC 447 Section 6 - Team 10
authors: Zakari James, Rukvith Reddy Challa, Ayodeji Adesina
status: Implemented design; production rollout and live UAT pending
---

# Document Control

| Version | Date | Summary |
|---|---|---|
| 1.0-1.2 | Fall 2026 | Initial architecture, Supabase model, and interface design. |
| Final | December 3, 2026 | Reconciled design with the Sprint 3 implementation, migrations, routes, security controls, tests, and deployment configuration. |

# 1. Purpose and Design Goals

This document describes the implemented SiteSync release candidate. The design prioritizes project isolation, role correctness, normalized drawing coordinates, durable revision/ticket/markup data, safe private files, and a deployment that keeps the browser and API on one origin.

The architecture must satisfy five central properties: (1) permissions fail closed in both API and database; (2) the browser never owns a Supabase token; (3) files and rows cannot become inconsistent; (4) drawing annotations remain aligned across devices and zoom levels; and (5) the release can be verified with reproducible migrations, seeded data, and automated tests.

# 2. Architecture

![Implemented SiteSync architecture](figures/architecture.png)

## 2.1 Component Responsibilities

| Component | Responsibility |
|---|---|
| React 19 SPA | Routes, role-aware navigation, forms, viewer, markups, ticket lists/details, media gallery, reports, settings, and error states. |
| Express 4 / TypeScript API | Sessions, validation, authorization, orchestration, signed URLs, PDF generation, thumbnails, and Supabase gateway calls. |
| Supabase Auth | Account identity, confirmation, sign-in, reset tokens, and short-lived access tokens. |
| PostgreSQL | Domain records, foreign keys, checks, triggers, RLS, audit/history/notification events, and Admin RPCs. |
| Supabase Storage | Private drawing, media, document, and report objects with path-based policies. |
| GitHub Actions | Tests/builds on pushes and PRs; scheduled report-retention job. |
| Render | One production service serving the API and compiled SPA with `/health`. |

## 2.2 Request and Session Flow

1. The browser submits credentials to `POST /api/session` over the same origin.
2. The API authenticates through Supabase Auth and stores the access token only in server memory.
3. The browser receives a random opaque cookie: `HttpOnly`, `SameSite=Strict`, `Secure` in production, and path `/api`.
4. On each API request, the server resolves the session, reloads the current profile/role/memberships, and creates a Supabase client using the publishable key plus that user's JWT.
5. Express authorization executes first; PostgreSQL RLS and triggers independently enforce the same boundary.
Cookie-authenticated writes must also carry the configured same-origin `Origin` header. No service-role key is used. The backend refuses `service_role` or `sb_secret_` credentials to prevent accidental privilege bypass.

## 2.3 Deployment Topology

Render builds database verification, backend TypeScript, and the frontend bundle, then starts one Node process. Express serves `/api`, `/health`, frontend assets, and the SPA fallback. Supabase remains the managed identity/data/file provider. One origin is required because a strict session cookie is deliberately not designed for cross-site use.

# 3. Data Design

![Final entity-relationship overview](figures/er-diagram.png)

## 3.1 Core Tables

| Table | Primary relationships and design notes |
|---|---|
| roles | Lookup containing Admin, Project Manager, Contractor, Pending, and Denied. |
| users | One-to-one with `auth.users`; role, display name, normalized email, active flag. |
| projects | Manager FK to users; IANA time zone; archive timestamp makes content read-only. |
| project_memberships | Composite key `(project_id, user_id)`; the project-content trust boundary. |
| drawings | One project sheet; title, discipline, and sheet number unique within project. |
| drawing_revisions | One drawing to many numbered revisions; private file metadata and uploader. |
| tickets | One revision/page/pin; creator, optional Contractor assignee, due date, status. |
| ticket_activity | Immutable status/create history written by trigger in the ticket transaction. |
| comments | Ticket discussion; append-only after creation. |
| markups | Revision/page/author/layer plus bounded normalized point geometry. |
| media | Ticket file metadata, kind, MIME/size, optional generated thumbnail key. |
| documents | Project document metadata and unique private object key. |
| notifications | User-owned event, message, optional project/ticket links, read timestamp. |
| security_audit | Admin action, actor, target, detail, time; trigger-written and read-only. |

Private schemas `sitesync_authz`, `sitesync_app`, and `sitesync_provisioning` hold permission helpers and triggers and are not exposed through the Data API. `public.admin_list_users()` and `public.expired_reports()` are narrowly granted Admin RPCs.

## 3.2 Coordinates and Revision Model

Ticket pins use `x_norm` and `y_norm` in `[0,1]`. Markup geometry is `{ "points": [[x,y], ...] }`, capped at 2,000 points and 64 KB. Both carry `revision_id` and `page_no`, so resizing changes presentation, not stored location. A database trigger assigns the next revision number per drawing. Only the latest revision accepts edits; prior revisions are historical views.

## 3.3 Status and Concurrency

Database status values are Open, In Progress, Review, and Complete. The API uses stale-write protection on ticket updates; a request carries the observed update time and is rejected or safely layered when another actor has changed the row. Status history is created in the same database transaction, preventing a status without its audit history.

# 4. File Storage Design

| Bucket | Object path | Accepted type and limit | Writers |
|---|---|---|---|
| drawings | `{project}/{drawing}/rev-{n}-{uuid}.{ext}` | PDF/PNG/JPEG, 50 MB | PM/Admin members |
| media | `{project}/{ticket}/{media}.{ext}` plus thumbnail | JPEG/PNG/HEIC/HEIF 10 MB; MP4/MOV 100 MB | Assigned Contractor or PM/Admin |
| documents | `{project}/{document}.{ext}` | PDF/images/DOCX/XLSX/CSV/TXT, 50 MB | PM/Admin members |
| reports | `{project}/{timestamp}_{report}.pdf` | PDF, 50 MB | PM/Admin members |

All buckets are private. Type and size are checked by the browser, API, and bucket configuration; the API also inspects signature bytes. The API uploads first, then inserts the row. Insert policies verify the object exists. If insertion fails, the new unreferenced object is deleted. Signed read URLs expire in 15 minutes. Reports older than 30 days are enumerated by an Admin-only RPC and removed by a daily workflow through the Storage API.

# 5. Security Design

## 5.1 Defense in Depth

| Layer | Controls |
|---|---|
| Browser | Role-aware controls, validation, no Supabase token persistence. |
| Session/API | Opaque cookie, origin enforcement, rate limits, profile/membership refresh, input schemas. |
| Database | Least-privilege grants, RLS on every domain table, immutable guards, role/membership helper functions. |
| Storage | Private buckets, membership/path policies, content checks, short-lived signed URLs. |
| Audit | Trigger-written ticket history, notifications, and security audit records. |
| Delivery | Locked dependencies, CI tests/builds, environment-only publishable settings, secret-key refusal. |

## 5.2 Permission Summary

Admins manage users/projects globally but require membership for content. PMs manage content on their projects. Contractors read assigned tickets and project-wide sheets/markups/documents, update assigned-ticket progress and comments, and upload assigned-ticket media. Pending, Denied, inactive, non-member, and signed-out personas fail closed. The measured matrix is maintained in `docs/RLS-REVIEW.md`.

## 5.3 Rate and Size Limits

Sign-in is limited to 10 attempts per IP per 15 minutes. Sign-up, reset email, and password changes are each limited to 5 in their applicable scope. JSON bodies are capped at 32 KB. Drawing/document uploads are capped at 50 MB; media routes permit up to 100 MB for video.

# 6. API Design

All JSON routes are under `/api`; `/health` is public and outside the prefix.

| Method/path group | Responsibility | Authorization |
|---|---|---|
| POST `/signup`, POST/DELETE `/session` | Account creation and session lifecycle | Public/signed-in; same-origin writes |
| GET/PATCH `/me`, POST `/me/password` | Profile/status and password update | Any signed-in account |
| POST `/password/forgot`, POST `/password/reset` | Recovery email and token password change | Public |
| GET `/projects`, GET `/projects/:id` | Membership-scoped projects | Approved user/member |
| GET/POST `/projects/:id/sheets`, GET `/sheets/:id` | Sheet listing/creation/detail | Member; write PM/Admin |
| POST `/drawings?sheetId=`, GET `/revisions/:id/file` | Drawing upload and signed file URL | PM/Admin upload; member read |
| GET/POST `/revisions/:id/markups`, DELETE `/markups/:id` | Markup persistence | Member; delete by author/manager |
| POST `/tickets`, GET/PATCH `/tickets/:id`, POST comments | Ticket lifecycle | Role and assignment rules |
| GET `/projects/:id/tickets`, GET contractors | Manager list/filter and assignment choices | PM/Admin |
| GET `/my-tasks` | Sorted Contractor assignments | Contractor |
| GET/POST `/tickets/:id/media`, GET `/media/:id/url` | Evidence upload/list/view | Ticket-readable users; write rules |
| GET/POST/DELETE project documents | Project document management | Member read; PM/Admin write |
| POST `/projects/:id/reports` | Filtered PDF generation/storage | PM/Admin |
| GET/POST notification routes | List, unread count, mark read | Owner only |
| `/admin/users`, `/admin/projects`, memberships, `/admin/audit` | Administration | Admin only |

# 7. Frontend Design

![Primary role workflows](figures/workflows.png)

## 7.1 Route Map

| Route | Screen and guard |
|---|---|
| `/signin`, `/signup`, `/forgot-password`, `/reset-password` | Public account pages. |
| `/pending` | Pending, Denied, inactive, or unprovisioned account state. |
| `/projects` | Approved Admin/PM home and member project list. |
| `/projects/:id/sheets` | Member sheet list; PM/Admin creation/upload controls. |
| `/projects/:id/sheets/:sheetId` | Member drawing workspace and revision selector. |
| `/projects/:id/tickets` | PM/Admin All Tickets, filters, inline edits, export. |
| `/projects/:id/tickets/:ticketId` | Authorized ticket detail, history, comments, media. |
| `/projects/:id/documents` | Member documents; write controls for PM/Admin. |
| `/my-tasks` | Contractor home and due-date-sorted assignments. |
| `/notifications`, `/settings`, `/help` | Any signed-in user. |
| `/admin` | Admin-only accounts/projects/members/audit. |
| Unknown/wrong role | 404 or 403 with safe navigation. |

## 7.2 Workspace State

The workspace loads sheet metadata, revision list, signed file URL, revision tickets, and page markups. View transforms are local UI state. Markup creation/deletion is immediately server-backed. Undo reverses the user's own current-session create/delete; redo replays it through the API. Layer visibility is per viewer and intentionally not persisted.

## 7.3 Error and Accessibility Behavior

Forms keep field errors near inputs. Network pages provide retry rather than blank content. Keyboard users receive a skip link, visible focus, logical tab order, and Esc-to-close dialogs. Light/dark theme is available before and after sign-in. A live keyboard walkthrough remains part of the release UAT.

# 8. Reporting and Background Work

ReportService receives the same filters used by All Tickets, loads up to 300 tickets, renders a PDF with header/filter/summary/ticket blocks/photo thumbnails/page numbers, uploads a copy to the reports bucket, and streams the download. If storing the copy fails, the download still succeeds and the response records that it was not stored. Empty results render an explicit message.

The retention workflow runs daily, authenticates as a designated Admin through normal credentials, calls the Admin-only expired-report RPC, and deletes expired objects using the Storage API. No secret/service-role key is introduced.

# 9. Testing and Verification Design

| Layer | Strategy | Verified result |
|---|---|---|
| Database | PGlite applies live schema/migrations and tests RLS, triggers, grants, Storage policies, rollback/reapply, schema contract, seed idempotence | 74 passed |
| Backend | Node test runner against in-memory gateway and mock Supabase HTTP service; local servers for route integration | 70 passed |
| Frontend | Pure route, permission, validation, markup, filtering, sorting, and coordinate tests | 30 passed |
| Build | Database migration build, TypeScript no-emit check, Vite production bundle | All passed |
| Manual | Seeded role-based script, keyboard/error checks, production health, two-device persistence | Script complete; live run pending |

Tests deliberately cover wrong-role and non-member denials, file boundary/signature cases, stale writes, audit/history immutability, report storage failure, cookie flags, same-origin enforcement, migration refusal/reapplication, and the eight-persona RLS read matrix.

# 10. Deployment and Operations

`render.yaml` defines the single web service. The production environment requires `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `CLIENT_ORIGIN`; the server refuses secret credentials. Supabase redirect URLs must match the Render origin. Migrations are applied in order by the project owner, then controlled test accounts and Harbor House data are seeded. `/health` verifies the service, the E2E checklist verifies roles, and SCRUM-71 verifies cross-device persistence.

Operational limitations are explicit: server restart drops in-memory sessions; free-tier sleep causes sign-out; notification updates poll; media delete and report drawing excerpts are deferred. Monitoring is currently health-check and workflow/test based rather than a full observability platform.

# 11. Key Design Decisions and Tradeoffs

| Decision | Reason and consequence |
|---|---|
| Use user JWT + publishable key, never service role | Preserves RLS for every call and limits blast radius. |
| Keep browser tokenless | Reduces exposure to script-accessible storage; requires server-side session state. |
| Require membership even for Admin content | Prevents global Admin from implicitly reading every project's construction data. |
| Normalize drawing coordinates | Allows consistent pins/markups across zoom, viewport, and device sizes. |
| Store file before row | Prevents rows pointing at missing objects; requires cleanup on row failure. |
| Trigger audit/history/notifications | Every write path produces consistent evidence, even if a route changes. |
| Single-origin deployment | Makes strict cookies and CSRF origin checks simple; couples frontend/backend release. |
| Poll notifications | Simple and reliable for the course release; realtime is deferred. |
| In-memory sessions | Avoids storing browser tokens and extra infrastructure; restart signs users out. |

# 12. Requirements Mapping

| Design area | SRS requirements |
|---|---|
| Identity/session/admin | FR-01-FR-06 |
| Projects/sheets/revisions | FR-07-FR-10 |
| Workspace/markups | FR-11-FR-12 |
| Tickets/history/lists | FR-13-FR-19 |
| Media/documents/notifications | FR-20-FR-23 |
| Reports/retention | FR-24-FR-26 |
| Settings/routes/accessibility | FR-27-FR-28 |

# 13. References

- `docs/SRS-V3.md`, `docs/RLS-REVIEW.md`, `docs/DECISIONS.md`, `docs/PRE-LIVE-AUDIT.md`.
- `docs/SETUP.md`, `docs/DEPLOY.md`, and `docs/E2E-TEST-SCRIPT.md`.
- `database/migrations`, `database/tests`, `backend/src`, `frontend/src`, and `.github/workflows`.
- `database/seed/test-project.sql` for representative data.
