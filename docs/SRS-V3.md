---
title: SiteSync
subtitle: Software Requirements Specification
version: Version 3.0 - Sprint 3 Final
date: December 3, 2026
team: CMSC 447 Section 6 - Team 10
authors: Zakari James, Rukvith Reddy Challa, Ayodeji Adesina
status: Release candidate; live deployment and two-device UAT remain tracked separately
---

# Document Control

## Revision History

| Version | Date | Contributors | Summary |
|---|---|---|---|
| 1.0 | September 2026 | Team 10 | Initial scope, roles, data model, and planned workflows. |
| 2.0 | November 4, 2026 | Team 10 | Sprint 2 viewer, markups, tickets, Supabase schema, roles, and integration updates. |
| 3.0 | December 3, 2026 | Team 10 | Final implementation coverage, traceability, use cases, current data model, test evidence, release notes, and deployment plan. |

## Team Contributions

| Member | Verified areas represented in this version |
|---|---|
| Zakari James (`MJ75417`) | Full application integration, Supabase/Postgres/Storage implementation, frontend redesign, release engineering, and implementation notes. |
| Rukvith Reddy Challa (`rukvith21`) | Drawing viewer, markups, ticket interaction, saved-plan verification, Sprint 3 documentation integration, and SCRUM-107 final document updates. |
| Ayodeji Adesina (`ayodeja1`) | Backend/API and requirements organization, validation and permission evidence, UI documentation, and review support. |

## Document Purpose

This SRS describes SiteSync as implemented in the Sprint 3 release candidate. It distinguishes completed features from partial or deferred scope, maps requirements to implementation and tests, and records what still requires a live environment. The companion System Design Document explains the implementation structure and technical decisions.

# 1. Current System Overview

SiteSync is a web-based construction punch-list system. Project members open a drawing sheet and revision, place ticket pins using normalized page coordinates, add markups, collaborate through comments and media, track status history, and export filtered PDF reports. The browser is a React single-page application, the server is an Express/TypeScript API, and Supabase supplies authentication, PostgreSQL, Row Level Security, and private file storage.

The release candidate contains the implemented feature set and 174 passing automated tests. Production deployment, live Supabase migration execution, live user-acceptance testing, and the two-device persistence test are operational tasks tracked outside SCRUM-107. The document therefore reports automated results as passed and live UAT as pending; it does not claim that a production test occurred.

![Implemented SiteSync architecture](figures/architecture.png)

## 1.1 Roles and Account States

| Role or state | Capabilities |
|---|---|
| Admin | Global user, role, project, membership, and audit administration. Project content still requires membership. |
| Project Manager | Creates sheets, uploads revisions, creates/assigns tickets, manages project content, and exports reports. |
| Contractor | Sees assigned tickets, comments, uploads evidence, changes permitted progress states, and views project sheets/documents. |
| Pending | New sign-up awaiting approval; no project access. |
| Denied | Rejected account; no project access. |
| Inactive | Deactivated account; no project access until reactivated. |

## 1.2 Operational Context

Approved users require a current browser and network connection. Project data is server-backed; the removed local-preview workflow is not part of the final system. A single-origin deployment serves the React app and `/api` from one Render web service so strict session cookies work without cross-origin configuration. Supabase availability is an external dependency.

## 1.3 Final Scope

| Scope item | Final status | Evidence or justification |
|---|---|---|
| Account registration, approval, denial, deactivation, reset, and settings | Implemented | Account routes, profile trigger, backend and frontend tests. |
| Role- and membership-based authorization | Implemented | Express checks, RLS policies, triggers, and measured persona matrix. |
| Projects, sheets, drawing revisions, signed viewing URLs | Implemented | Sheet/revision routes, Storage policies, upload validation tests. |
| Saved markups, layers, undo/redo, revision selector | Implemented | Markup API/UI and persistence tests; older revisions are read-only. |
| Ticket lifecycle, assignment, due dates, history, comments | Implemented | Ticket API/UI, database triggers, role tests. |
| Photo/video attachments and thumbnails | Implemented | Media endpoint, private bucket, file signature and limit tests. |
| Filtered PDF report export and 30-day retention | Implemented | Report service, reports bucket, daily retention workflow, tests. |
| Documents and in-app notifications | Implemented | Routes, policies, triggers, unread badge, tests. |
| Production deployment and live Supabase UAT | Partially complete | Configuration and instructions are complete; credentials, migrations, and production click-through require the team account. |
| Two-device save/reload test | Pending operational test | Script is complete; execution depends on a deployed shared environment (SCRUM-71). |
| Drawing excerpt inside exported PDF | Deferred | Requires server-side PDF rasterization; report still contains header, filters, summary, ticket blocks, and photo thumbnails. |
| Realtime push updates | Deferred | Notification badge polls once per minute. |
| RFIs, submittals, and field reports | Deferred | Future product scope; not required for the final punch-list workflow. |
| Local role picker and localStorage-only preview | Dropped | Conflicted with authenticated server-backed roles and persistence. |

# 2. Stakeholders and Constraints

## 2.1 Stakeholders

| Stakeholder | Interest |
|---|---|
| Customer reviewers | Approve construction workflow, usability, and sprint deliverables. |
| Admins | Govern accounts, projects, memberships, and the security audit log. |
| Project Managers | Organize sheets and revisions, assign work, verify completion, and report progress. |
| Contractors | Receive, update, and document assigned punch-list work. |
| CMSC 447 instructional staff | Evaluate requirements, design, evidence, and professional quality. |
| Team 10 | Develop, test, deploy, document, and maintain SiteSync. |

## 2.2 Constraints and Assumptions

- Pins and markups use normalized coordinates so they remain aligned at different zoom levels and screen sizes.
- UUIDs are generated by the database; timestamps are stored as `timestamptz` in UTC.
- Every content read or write is constrained by project membership; Admin privileges do not bypass project membership for content.
- The browser never stores a Supabase access token. It receives an opaque `HttpOnly`, `SameSite=Strict` session cookie scoped to `/api`.
- The backend uses the publishable key plus the signed-in user's JWT; no Supabase service-role or secret key is accepted.
- All four Storage buckets are private. The API returns signed URLs that expire after 15 minutes.
- Sessions are held in server memory and last at most the Supabase access-token lifetime, currently one hour.

# 3. Business Rules

| ID | Final rule | Enforcement |
|---|---|---|
| BR-01 | Pins and markups remain attached to their drawing revision and page. | Normalized coordinates, revision/page foreign keys, UI tests. |
| BR-02 | Users access project content only when they are active, approved members of that project. | API authorization plus RLS helper functions. |
| BR-03 | Contractors see assigned tickets only and cannot create, assign, complete, or reopen tickets. | API role checks, grants, RLS, and update-guard trigger. |
| BR-04 | Only the latest drawing revision is editable; older revisions are read-only. | Workspace behavior and API checks. |
| BR-05 | Every new account starts Pending and receives no project permission until approved. | Auth profile trigger and fail-closed role helpers. |
| BR-06 | Admin management actions are global, but Admin project content access still needs membership. | Separate global admin routes and project membership policies. |
| BR-07 | An assignee must be an active Contractor who belongs to the ticket's project. | API validation and database trigger. |
| BR-08 | Overdue means not Complete and due date before today in the project's IANA time zone. | Shared ticket-policy function used by API and UI. |
| BR-09 | Ticket status history and security audit records are append-only and trigger-written. | Database triggers and grants. |
| BR-10 | A file must exist in private Storage before its database record is inserted. | Store-first API flow, object-exists RLS check, cleanup on failed insert. |

# 4. Final Functional Requirements

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-01 | A visitor can sign up with a valid email, display name, and matching 8-72 character password. | High | Implemented |
| FR-02 | A user can sign in, sign out, request a password reset without email enumeration, and set a new password. | High | Implemented |
| FR-03 | An Admin can approve/deny users, change roles, and deactivate/reactivate other accounts. | High | Implemented |
| FR-04 | Pending, Denied, and inactive users can view only their account status and own basic profile/notifications. | High | Implemented |
| FR-05 | An Admin can create/archive/restore projects and add/remove approved members. | High | Implemented |
| FR-06 | The database records protected administrative changes in a read-only security audit log. | High | Implemented |
| FR-07 | Approved members can list their projects; managers can organize sheets by discipline and sheet number. | High | Implemented |
| FR-08 | A PM or Admin can upload validated PDF/PNG/JPEG drawing revisions up to 50 MB. | High | Implemented |
| FR-09 | Members can view drawing files through short-lived signed URLs, navigate pages, zoom, fit, pan, and download. | High | Implemented |
| FR-10 | The workspace exposes a revision selector and makes non-latest revisions read-only. | High | Implemented |
| FR-11 | Members can create page-specific freehand markups on the latest revision using normalized coordinates. | High | Implemented |
| FR-12 | Markups support named layers, visibility toggles, immediate save, and session undo/redo. | Medium | Implemented |
| FR-13 | PMs and Admins can create pinned tickets with title, optional description, assignee, and due date. | High | Implemented |
| FR-14 | PMs and Admins can assign only active project Contractors and can later change assignee/due date. | High | Implemented |
| FR-15 | Contractors can view only assigned tickets and move them through permitted progress states, but not Complete. | High | Implemented |
| FR-16 | PMs and Admins can complete or reopen tickets; all authorized roles can post comments. | High | Implemented |
| FR-17 | Ticket creation and every status change create immutable history with actor, prior state, new state, and time. | High | Implemented |
| FR-18 | Managers can filter all project tickets by status, contractor, sheet, and overdue; filters remain in the URL. | Medium | Implemented |
| FR-19 | Contractors receive a due-date-sorted My Tasks list with undated items last. | Medium | Implemented |
| FR-20 | Authorized users can attach validated photos/videos; photos receive a server thumbnail when decodable. | Medium | Implemented |
| FR-21 | Project members can list/download documents; PMs/Admins can upload/delete supported documents up to 50 MB. | Medium | Implemented |
| FR-22 | Users receive in-app notifications for assignment, relevant status/comment changes, and account approval. | Medium | Implemented |
| FR-23 | The sidebar displays an unread notification count and users can mark their own notifications read. | Low | Implemented |
| FR-24 | PMs/Admins can export the current ticket filters as a PDF punch-list report. | High | Implemented |
| FR-25 | A report with no matches states that no tickets match the selected filters. | Medium | Implemented |
| FR-26 | Exported reports are stored privately and eligible for deletion after 30 days. | Medium | Implemented |
| FR-27 | Settings allow display-name, password, and light/dark theme changes. | Medium | Implemented |
| FR-28 | The application provides role-aware route guards, 403/404 states, help content, visible focus, and keyboard navigation. | Medium | Implemented; live accessibility walkthrough pending |

## 4.1 Final Traceability Matrix

| Requirements | Implementation | Primary tests/evidence | Jira scope | Status |
|---|---|---|---|---|
| FR-01-FR-04 | Account pages; account/session API; profile trigger | Frontend validation tests; backend auth tests; database Pending/Denied tests | SCRUM-63, 65, 66 | Implemented |
| FR-05-FR-06 | Admin page/routes; audit triggers; membership policies | Admin endpoint tests; RLS matrix; audit tests | SCRUM-81-85 | Implemented |
| FR-07-FR-10 | Projects/sheets/workspace; drawing Storage API | Sheet, upload, signature, URL, revision tests | SCRUM-72-80 | Implemented |
| FR-11-FR-12 | Markup routes and workspace layers/history | Markup geometry, page, layer, permission tests | SCRUM-55, 67-71 | Implemented; SCRUM-71 live test pending |
| FR-13-FR-17 | Ticket API/pages; assignment and history triggers | Backend ticket tests; DB lifecycle and stale-write tests | SCRUM-86, 92-95 | Implemented |
| FR-18-FR-19 | All Tickets and My Tasks | Filter, overdue, and due-date sort tests | SCRUM-92-95 | Implemented |
| FR-20 | Media route, gallery, thumbnail service | Boundary/type/signature/media permission tests | SCRUM-86-90 | Implemented |
| FR-21-FR-23 | Documents/notifications routes and pages; triggers | Document permission tests; notification ownership tests | Sprint 3 expansion | Implemented |
| FR-24-FR-26 | ReportService, reports bucket, retention workflow | Filtered/empty/stored report and retention tests | SCRUM-98-102 | Implemented |
| FR-27-FR-28 | Settings, themes, route guards, help, error states | Frontend routing/validation tests; manual E2E script | SCRUM-103-107 | Implemented; live walkthrough pending |

# 5. Use Cases and UX Workflows

![Primary role workflows](figures/workflows.png)

## UC-01 Register and Reach Pending State

**Actor:** Visitor. **Precondition:** No authenticated session. **Flow:** Open Sign Up; enter email, display name, and matching password; submit; confirm email when enabled; sign in. **Result:** A Pending profile exists and the user sees only the status page. **Exceptions:** Duplicate email and invalid fields produce non-revealing, field-specific messages.

## UC-02 Approve or Deny an Account

**Actor:** Admin. **Precondition:** Admin is active. **Flow:** Open Admin; review pending users; choose Admin, Project Manager, Contractor, or Denied; confirm. **Result:** Role changes, an audit entry is written, and approval creates a notification. The user's pending page detects approval and routes to the role home.

## UC-03 Create a Project and Add Members

**Actor:** Admin. **Flow:** Enter project name, IANA time zone, and active PM; create; add approved users. **Result:** The project, creating Admin, and manager memberships are created together. Archived projects reject new members and writes.

## UC-04 Add a Sheet and Upload a Revision

**Actor:** PM or Admin project member. **Flow:** Open project Sheets; create a unique sheet number/title/discipline; select a supported drawing file; upload. **Result:** The private file is stored, then a numbered revision row is inserted and the workspace opens. Invalid or oversized files leave the current revision unchanged.

## UC-05 Review Drawing Revisions

**Actor:** Project member. **Flow:** Open a sheet; choose a revision; navigate pages and zoom/pan/fit. **Result:** A signed drawing URL loads and pins/markups remain aligned. The latest revision is editable; older revisions are visibly read-only.

## UC-06 Create and Reload a Markup

**Actor:** Project member. **Flow:** Select a layer; draw on the latest revision; undo/redo or hide/show layers; reload. **Result:** Markups are stored by revision and page and return at the same normalized position. Authors can delete their own; managers can delete any.

## UC-07 Create and Assign a Ticket

**Actor:** PM or Admin. **Flow:** Enable Place Ticket; choose a point; enter title, optional description, valid Contractor, and due date; save. **Result:** A pinned Open ticket is created, assignment is validated twice, and the Contractor receives a notification.

## UC-08 Contractor Completes Assigned Work Evidence

**Actor:** Contractor. **Flow:** Open My Tasks; choose assigned ticket; move Open to In Progress or Review; comment; upload valid media. **Result:** Changes persist, history records status, and a thumbnail is generated for a supported photo. Complete/reopen and assignment controls are unavailable and server-denied.

## UC-09 Manager Reviews and Closes Work

**Actor:** PM or Admin. **Flow:** Filter All Tickets; open Review ticket; inspect comments/media/history; mark Complete or reopen. **Result:** Status changes atomically with an immutable history row and relevant notifications.

## UC-10 Export a Filtered Report

**Actor:** PM or Admin. **Flow:** Set status/contractor/sheet/overdue filters; preview; export. **Result:** A PDF with filters, summary, ticket blocks, up to three photo thumbnails, and page numbers downloads and is stored privately. Empty results produce an explicit message.

## UC-11 Manage Project Documents

**Actor:** PM/Admin for writes; any member for reads. **Flow:** Upload a validated document; list/download; optionally delete with confirmation. **Result:** The file and row remain consistent under BR-10 and private signed access.

## UC-12 Two-Device Collaboration

**Actors:** PM on Device A and Contractor on Device B. **Flow:** PM creates/assigns a ticket and markup; Contractor reloads, changes status, comments, and adds media; PM reloads; both sign out and swap devices. **Expected result:** All data persists centrally and stale writes never silently overwrite changes. **Current status:** Scripted in `docs/E2E-TEST-SCRIPT.md`; live execution is SCRUM-71.

# 6. Data and Architecture Validation

## 6.1 Final Data Model

![Final entity-relationship overview](figures/er-diagram.png)

| Entity | Purpose and key constraints |
|---|---|
| roles | Admin, Project Manager, Contractor, Pending, Denied. |
| users | Auth-linked profile, display name, role, active flag. |
| projects | Name, manager, IANA time zone, archive timestamp. |
| project_memberships | Composite project/user membership boundary. |
| drawings | One sheet with discipline and unique project sheet number. |
| drawing_revisions | Numbered private drawing file, page count, size, uploader. |
| tickets | Revision/page/pin, title, optional description, status, creator, assignee, due date. |
| ticket_activity | Immutable create/status history. |
| comments | Ticket discussion, author, time. |
| markups | Revision/page geometry, author, layer name. |
| media | Ticket attachment metadata and optional thumbnail key. |
| documents | Project document metadata and private storage key. |
| notifications | User-owned events and read timestamp. |
| security_audit | Trigger-written administration events and details. |

## 6.2 Representative Seed Data

The reproducible Harbor House seed is code-reviewed and idempotent. It is sample system data used by automated and manual acceptance; it does not contain real customer information.

| Type | Representative record |
|---|---|
| Project | Harbor House; `America/New_York` |
| Sheets | A-101 Level 01 Floor Plan; A-201 Exterior Elevations; S-101 Foundation Plan |
| Roles | Admin Zakari James; PM Rukvith Challa; Contractor Jordan Lee; Pending Alex Kim |
| Ticket | Replace cracked tile, Unit 2 bath - In Progress - due three days ago - Contractor - overdue |
| Ticket | Adjust door closer, Room 104 - Complete - not overdue |
| Comment | "Waiting on matching tile; installing Thursday." |
| Markup | Field notes layer with normalized points on A-101 revision 1 page 1 |
| Notification | "Your account was approved as Contractor. Welcome to SiteSync." |

## 6.3 External Interfaces

| Interface | Working behavior |
|---|---|
| Supabase Auth | Registration, email confirmation, password reset, user JWT, session refresh boundaries. |
| Supabase Postgres | Relational data, constraints, triggers, RLS, Admin RPCs. |
| Supabase Storage | Four private buckets: drawings, media, documents, reports; signed URLs and path policies. |
| Render | Single-origin build/start blueprint and `/health` check. Deployment requires team credentials. |
| GitHub Actions | Database/backend/frontend tests and builds on pushes/PRs; daily report-retention workflow. |

# 7. Non-Functional Results

| ID | Quality attribute | Final target | Measured result on December 3, 2026 | Result |
|---|---|---|---|---|
| NFR-01 | Reliability | Automated release suite completes with no failures | 74 database + 70 backend + 30 frontend = 174/174 passing | Pass |
| NFR-02 | Build integrity | All packages build from locked dependencies | Database migration build passed; backend `tsc --noEmit` passed; Vite production build passed | Pass |
| NFR-03 | Authorization | Every waiting/denied/inactive/outsider persona fails closed | RLS matrix covered Admin, PM, Contractor, Outsider, Pending, Denied, Inactive, and signed-out; all 8 persona checks passed | Pass |
| NFR-04 | Data integrity | Migrations are reproducible and reversible where supported | 12 migrations applied cleanly; 10 rollback/reapply checks passed | Pass |
| NFR-05 | Upload safety | Boundary, type, size, signature, and cleanup behavior enforced | Backend tests passed exact-limit, one-byte-over, renamed file, HTTP 413, and cleanup cases for drawings/media/documents | Pass |
| NFR-06 | Session security | No browser token; strict protected cookie and same-origin writes | Cookie, origin, logout, duplicate-cookie, rate-limit, and secret-key refusal tests passed | Pass |
| NFR-07 | Frontend performance proxy | Production bundle builds in a practical CI interval | Vite transformed 1,654 modules and built in 1.51 seconds on the verification machine; main JS was 746.33 kB (224.51 kB gzip) | Pass with optimization note |
| NFR-08 | Accessibility | Keyboard-first navigation and visible error recovery | Skip link, focus styles, Esc dialogs, and retry states implemented; live keyboard walkthrough remains in UAT | Partial - live test pending |

# 8. Testing Evidence

## 8.1 Automated Verification Summary

| Package | Tests | Build result |
|---|---:|---|
| Database | 74 passed, 0 failed | All 12 migrations apply; 10 reversible migrations roll back and reapply |
| Backend | 70 passed, 0 failed | TypeScript check passed |
| Frontend | 30 passed, 0 failed | Vite production build passed |

## 8.2 Representative Test Cases

| # | Test case | Expected and observed result | Layer | Status |
|---:|---|---|---|---|
| 1 | Invalid and duplicate sign-up | Field messages; duplicate email refused without role injection | UI/API | Pass |
| 2 | Unconfirmed sign-in | User is told to confirm email rather than seeing a generic password error | API | Pass |
| 3 | Pending/Denied/inactive access | Own status only; no project data or stale memberships | DB/API | Pass |
| 4 | Admin self-protection | Admin cannot change own role, deactivate self, or remove own membership | API/DB | Pass |
| 5 | Project creation | Valid manager/time zone accepted; invalid values rejected; creator/manager joined | API/DB | Pass |
| 6 | Drawing upload validation | Supported exact-limit file accepted; spoofed/empty/oversized file rejected | API | Pass |
| 7 | Store-before-row cleanup | Failed revision insert removes newly uploaded object | API/DB | Pass |
| 8 | Signed drawing URL | Project member receives safe short-lived URL; non-member denied | API/DB | Pass |
| 9 | Markup validation | Page, layer, coordinates, point count, bounds, and extra fields enforced | API/UI | Pass |
| 10 | Markup delete permissions | Author deletes own; PM/Admin delete any; other Contractor denied | API/DB | Pass |
| 11 | Contractor ticket permissions | Assigned-only read/progress/comment; create/edit/complete/reopen denied | API/DB/UI | Pass |
| 12 | Manager assignment | Active project Contractor accepted; outsider/wrong role rejected | API/DB | Pass |
| 13 | Status history | Create and every status change produce immutable history | DB/API | Pass |
| 14 | Overdue calculation | Project time zone used; Complete never overdue | Shared/API/UI | Pass |
| 15 | Due-date sorting | Earliest first; undated items last | UI/API | Pass |
| 16 | Media validation | Valid photo/video accepted; limits, type, signature, and cleanup enforced | API | Pass |
| 17 | Report export | Filtered PDF generated, stored, downloaded; Contractor denied | API | Pass |
| 18 | Empty report | PDF states that no tickets match | API | Pass |
| 19 | Report retention | Admin-only job lists expired reports and deletes via Storage API | API/DB | Pass |
| 20 | Single-origin production bundle | `/api` and SPA fallback coexist; cookie production flags tested | API/build | Pass |

## 8.3 UAT and Bug Summary

The automated suite uses PGlite, an in-memory gateway, and a mock Supabase HTTP server. The pre-live audit fixed origin normalization, confirmation/reset redirect handling, a re-runnable SCRUM-57 migration, Pending membership visibility (G-1), and unsafe document-file deletion (G-2). Live role walkthroughs, production email delivery, real Storage uploads, and SCRUM-71 are intentionally left unchecked until the shared Supabase and Render environments are configured.

# 9. Deployment Plan and Release Notes

## 9.1 Deployment Plan

1. Merge the release branch after CI passes.
2. Apply database migrations in order through the Supabase SQL Editor.
3. Configure a Render Blueprint using `render.yaml` with `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `CLIENT_ORIGIN`.
4. Configure Supabase Site URL and redirect URLs for the deployed origin.
5. Seed controlled demo accounts and Harbor House data; upload the fixture drawings.
6. Execute the role-based E2E script and production health checks.
7. Execute SCRUM-71 on two devices and attach evidence to Jira.
8. Add report-retention workflow secrets and run a dry run.

## 9.2 Release Notes

Version 3 adds server-backed revisions/markups, final ticket workflows, attachments, status history, overdue flags, reporting, documents, notifications, Pending/Denied approval, account deactivation, an Admin audit log, strengthened RLS, and a single-origin production configuration. The local-only role picker and persistence model are removed.

## 9.3 Known Issues

- Production deployment and live acceptance are not complete at document time.
- In-memory sessions are lost during a server restart or free-tier sleep.
- Notifications poll once per minute rather than using realtime push.
- Report PDFs omit a rasterized excerpt of the drawing.
- Media is append-only in this release; deletion is not available.
- HEIC thumbnails depend on server codec support and may fall back to a download placeholder.
- The Vite build warns that the main JavaScript chunk is larger than 500 kB; code splitting is future optimization.
- Locked dependencies report known npm audit findings; upgrades require compatibility review before changing the lockfiles.

## 9.4 Future Scope

RFIs, submittals, field reports, realtime notifications, persistent distributed sessions, drawing excerpts in reports, media deletion, bundle splitting, and deeper usability/performance studies are candidates for a later release.

# 10. Reporting, Security, and Privacy

The All Tickets page and exported punch-list PDF are the product's reporting surfaces. Report filters include status, contractor, sheet, and overdue. Reports are private, signed for short access, and eligible for removal after 30 days.

SiteSync stores construction project data and account contact information, not healthcare or payment data; HIPAA and PCI are not applicable. Privacy controls include project membership isolation, assigned-only Contractor ticket access, RLS on every table and bucket, private Storage, signed URLs, opaque cookies, same-origin write checks, password reset non-enumeration, audit trails, file signature validation, and refusal of service-role keys.

# 11. Validation Rules

| ID | Field | Final rule |
|---|---|---|
| DV-01 | Email | Valid address, at most 254 characters, normalized lower case. |
| DV-03 | Drawing | PDF/PNG/JPEG, 1 byte-50 MB, extension/MIME/signature must agree. |
| DV-07 | Ticket title | Required, at most 120 characters. |
| DV-08 | Ticket description | Optional, at most 4,000 characters. |
| DV-10 | Due date | Optional valid calendar date. |
| DV-13 | Comment | Required, at most 2,000 characters. |
| DV-14/15 | Display name | Required, at most 80 characters. |
| DV-16/17 | Password | 8-72 characters; confirmation must match. |
| DV-18 | Photo | JPEG/PNG/HEIC/HEIF; at most 10 MB. |
| DV-19 | Video | MP4/MOV; at most 100 MB. |
| DV-21 | Project name | Required, at most 120 characters. |
| DV-22 | Document | PDF/image/DOCX/XLSX/CSV/TXT; at most 50 MB. |

# 12. References

- Repository source, migrations, test suites, and CI configuration on the SCRUM-107 release branch.
- `docs/RLS-REVIEW.md` - measured permission matrix and gap resolution.
- `docs/E2E-TEST-SCRIPT.md` - role UAT, SCRUM-71, and demonstration flow.
- `docs/DEPLOY.md` and `docs/SETUP.md` - production and local procedures.
- `database/seed/test-project.sql` - reproducible Harbor House sample data.
- CMSC 447 SRS Version 3 rubric, 95 points, Sprint 3.

# 13. Approval Status

| Reviewer | Role | Decision | Date |
|---|---|---|---|
| Rukvith Reddy Challa | SCRUM-107 documentation integrator | Version 3 prepared and verified against the release-candidate branch | December 3, 2026 |
| Team 10 peer reviewer | Required before merge | Pending review | - |
| Customer/instructor | Sprint 3 acceptance | Pending review/demo | - |
