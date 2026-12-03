# SiteSync — CMSC 447 Team 10

Punch list documentation and field tracking for architectural and engineering
projects. Every punch item is a pin on a specific sheet of a specific drawing
revision. It has an owner, a due date, photos, comments and a status history,
so the people who fix an item and the people who verify it work from the same
record.

Zakari James, Rukvith Reddy Challa, Ayodeji Adesina · CMSC 447 Section 6 · Team 10

![SiteSync role workflows](docs/figures/workflows.png)

> **Release status (December 3, 2026).** The Sprint 3 release candidate and its
> automated verification are complete. Production deployment, the live
> role-based walkthrough and the two-device persistence test require the shared
> Supabase/Render environment and are tracked separately in
> [docs/E2E-TEST-SCRIPT.md](docs/E2E-TEST-SCRIPT.md).

## Features

| Area | What it does |
|---|---|
| **Accounts** | Sign-up with email confirmation; new accounts wait as **Pending** until an Admin approves them (or sets them to **Denied**). Sign-in, forgot/reset password and Settings (display name, password, light/dark theme) |
| **Roles** | **Admin**, **Project Manager**, **Contractor**. Project content needs project membership for every role, including Admin |
| **Admin** | Approve/deny users, change roles, deactivate/reactivate; create, archive and restore projects; add/remove members; read-only security audit log written by database triggers |
| **Sheets and drawings** | Sheets grouped by discipline (A-101, S-101 …); PDF/PNG/JPEG revisions up to 50 MB in a private bucket; revision selector where older revisions are read-only |
| **Workspace** | Zoom and pan the viewer; ticket pins that stay anchored at any zoom; saved freehand markups per revision and page, with named layers, visibility toggles and undo/redo |
| **Tickets** | Open → In Progress → Review → Complete. PMs and Admins create, assign (to project Contractors only) and set due dates. Overdue is calculated in the project's time zone. Comments, status history, and photos (10 MB) and videos (100 MB) with server-made thumbnails |
| **Lists** | **All tickets** (filter by status, contractor, sheet or overdue; inline edits) for managers; **My Tasks** for Contractors |
| **Reports** | Filtered PDF punch list, stored for 30 days (daily retention job) and downloaded |
| **Documents** | Project documents (PDF, images, Word, Excel, CSV, text, up to 50 MB) |
| **Notifications** | Assignment, status changes, new comments and account approval; unread badge in the sidebar |
| **Security** | Row Level Security on every table and bucket; an HttpOnly session cookie (the browser never holds Supabase tokens); same-origin checks; rate limits; uploads checked by type, size and file signature |

RFIs, field reports and submittals are future scope.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, React Router 6, Vite 6, react-pdf, lucide-react |
| Backend | Node 22, Express 4, TypeScript (run with tsx), supabase-js, PDFKit (reports), pdf-lib (page counts), sharp (thumbnails) |
| Database | Supabase Postgres with RLS, Supabase Auth and Supabase Storage |
| Tests | Node's built-in test runner; PGlite for database/RLS tests; a mock Supabase HTTP server for gateway tests |
| CI / deploy | GitHub Actions (`.github/workflows/ci.yml`); Render free web service (`render.yaml`) |

## Run it locally

Full steps are in [docs/SETUP.md](docs/SETUP.md). In short:

```bash
git clone <repository-url> && cd CMSC-447-Team-10
cp backend/.env.example backend/.env   # SUPABASE_URL + publishable key only
npm ci --prefix database && npm ci --prefix backend && npm ci --prefix frontend
# Apply database/migrations/*.sql in order in the Supabase SQL Editor (see SETUP)
npm --prefix backend run dev      # API on http://127.0.0.1:3001
npm --prefix frontend run dev     # app on http://127.0.0.1:5173 (proxies /api)
```

Seed the demo project **Harbor House** with `database/seed/test-project.sql`
and `npm --prefix backend run seed:drawings`.

**Tests and builds** (also run in CI on every push):

```bash
for p in database backend frontend; do (cd $p && npm test && npm run build); done
```

Never commit credentials, and never use a Supabase service-role or `sb_secret_`
key; the backend refuses them.

Verified on December 3, 2026: **74 database**, **70 backend** and **30
frontend** tests passed (174 total), and all three package builds passed. The
Vite production build reports a bundle-size optimization warning; it does not
fail the build.

## Deploy

One Render web service serves the built React app and the API from one origin.
That keeps the `SameSite=Strict` session cookie working with no CORS setup.
Click-by-click steps, environment variables, Supabase redirect URLs and
verification are in [docs/DEPLOY.md](docs/DEPLOY.md).

## Documentation

| Document | Purpose |
|---|---|
| [docs/SETUP.md](docs/SETUP.md) | Local setup, migrations, seed |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Production deployment (SCRUM-104) |
| [docs/E2E-TEST-SCRIPT.md](docs/E2E-TEST-SCRIPT.md) | Per-role manual test script, two-device test, 5-minute demo |
| [docs/test-accounts.md](docs/test-accounts.md) | Test accounts and short checklist |
| [docs/RLS-REVIEW.md](docs/RLS-REVIEW.md) | Permission matrix vs. business rules (SCRUM-105) |
| [docs/PRE-LIVE-AUDIT.md](docs/PRE-LIVE-AUDIT.md) | Go-live audit findings and fixes |
| [docs/JIRA-EVIDENCE.md](docs/JIRA-EVIDENCE.md) | Test evidence per Jira ticket |
| [docs/SRS-V3.md](docs/SRS-V3.md) | Final Sprint 3 Software Requirements Specification source |
| [docs/SDD-FINAL.md](docs/SDD-FINAL.md) | Final implementation-aligned System Design Document source |
| [docs/final/SiteSync_SRS_Version_3.docx](docs/final/SiteSync_SRS_Version_3.docx) | Submission-ready SRS Version 3 |
| [docs/final/SiteSync_SDD_Final.docx](docs/final/SiteSync_SDD_Final.docx) | Submission-ready final SDD |
| [docs/SRS-SDD-UPDATES.md](docs/SRS-SDD-UPDATES.md) | Historical reconciliation checklist used for SCRUM-107 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Implementation decisions |
| [docs/COMPLETION-REPORT.md](docs/COMPLETION-REPORT.md) | Status and remaining work |
| [docs/TODO-FOR-HUMAN.md](docs/TODO-FOR-HUMAN.md) | Steps that need dashboard access |

## Team

Team 10, CMSC 447 Software Engineering I

| Member | GitHub | Areas |
| --- | --- | --- |
| Zakari James | `MJ75417` | Full application integration, Supabase/Postgres/Storage, frontend redesign, release engineering |
| Rukvith Reddy Challa | `rukvith21` | Drawing viewer, markups, ticket interaction, saved-plan verification, final SRS/SDD/README integration |
| Ayodeji Adesina | `ayodeja1` | Backend/API, requirements organization, validation and permission evidence, UI documentation |

## Repository structure

```
CMSC-447-Team-10/
├── .github/        CI and retention workflows, PR and issue templates
├── frontend/       React + Vite app
├── backend/        Express + TypeScript API (Supabase gateway), scripts
├── database/       Migrations + rollbacks, seed, PGlite RLS tests
├── shared/         Ticket policy shared by frontend and backend
├── docs/           Documentation (see table above)
├── render.yaml     Render blueprint
├── CONTRIBUTING.md
└── README.md
```

## Git workflow

Work on feature branches (`yourname/scope-short-description`), open a pull
request, have it reviewed with CI passing, then merge. Do not push directly to
`main`; it should always deploy cleanly. Details are in
[CONTRIBUTING.md](CONTRIBUTING.md).
