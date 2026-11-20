# SiteSync — CMSC 447 Team 10

## Project

Modern punch list documentation and field tracking for architectural and engineering projects.

Zakari James, Rukvith Challa, Ayodeji Adesina · Section 6 Team 10

## Project Overview

A web application for documenting and tracking punch list items on
architectural and engineering construction projects. A punch list is the
running record of work that is incomplete, incorrect, or needs correction
before a project can be closed out.

The intended system organizes that record around project drawings and
documents, so that an item is tied to a specific location on a specific sheet
rather than living in a separate spreadsheet.

Planned functional areas:

- Project selection and navigation
- Sheets with revision history
- Tasks and punch list items
- RFIs (Requests for Information)
- Field Reports
- Documents and Photos
- Submittals
- Team management and Settings
- Document viewing with markup, zoom, filtering, download, and export

RFIs, field reports and submittals remain future scope. Everything else below
works on branch `feature/full-app`.

## What works now

- Accounts: sign-in, sign-up with Admin approval (Pending page), password reset, profile settings.
- Admin (S9): approve/deny users, change roles, create/archive projects, manage members, security audit log.
- Projects and sheets grouped by discipline; drawing revisions stored in Supabase Storage.
- Drawing workspace: PDF/image viewer with zoom and pan, ticket pins, saved markup layers, revision selector.
- Tickets: Open → In Progress → Review → Complete, assignment and due dates, overdue flags, comments, status history, photo/video gallery.
- All tickets (filters), My Tasks, PDF punch list export, project documents, in-app notifications, Help.

Every permission is enforced by the API and by Row Level Security. Start with
[docs/SETUP.md](docs/SETUP.md); the per-role checklist is in
[docs/test-accounts.md](docs/test-accounts.md), design choices in
[docs/DECISIONS.md](docs/DECISIONS.md), and status in
[docs/COMPLETION-REPORT.md](docs/COMPLETION-REPORT.md).

## Problem / Purpose

This repository contains the source code and project files for our CMSC 447
semester project.

Punch list tracking on construction projects is commonly handled with
spreadsheets, email threads, and printed drawings marked up by hand. That
approach separates an issue from the drawing it refers to, makes the current
status of an item hard to determine, and makes it easy for corrections to be
missed during closeout.

The purpose of this project is to keep punch list documentation, the drawings
it refers to, and its current status in one place, so that the people
responsible for correcting an item and the people responsible for verifying it
are working from the same record.

## Team

Team 10 - CMSC 447 Software Engineering I

| Member | GitHub | Sprint 1 area |
| --- | --- | --- |
| Rukvith Reddy Challa | `rukvith21` | Repository structure, frontend |
| TBD | `ayodeja1` | TBD |
| TBD | TBD | TBD |

## Repository Structure

```
CMSC-447-Team-10/
├── .github/              Pull request and issue templates
├── frontend/             React + Vite app (React Router)
├── backend/              Express + TypeScript API (Supabase gateway)
├── database/             Migrations, rollbacks, seed and RLS tests
├── shared/               Ticket policy shared by frontend and backend
├── tests/                Automated tests (reserved)
├── docs/                 Project documentation and deliverables
│   ├── sprint-reports/
│   ├── srs/
│   ├── diagrams/
│   ├── architecture/
│   └── ui-design/
├── .gitignore
├── CONTRIBUTING.md
└── README.md
```

Directories marked reserved contain a README explaining their intended scope.
The initial client application is implemented in `frontend/`.

## Frontend

**Initial team choice: React + Vite.**

Frontend code lives in [frontend/](frontend/). The first drawing-viewer
implementation uses React + Vite; the stack can be revisited by the team as
the project architecture takes shape. See [frontend/README.md](frontend/README.md)
for setup and current scope.

## Backend

**Review integration: Express + TypeScript + Supabase from the published
SCRUM-54 scaffold, extended on the SCRUM-53 draft branch. Live schema and
permission setup remain pending review.**

Backend code lives in [backend/](backend/). See
[backend/README.md](backend/README.md).

## Database

The team uses Supabase PostgreSQL. The deployed SCRUM-14 permission migration
and local database tests are in [database/](database/). See
[database/README.md](database/README.md) for scope, deployment and rollback.
The migration was applied to the shared project on 2026-10-27. Real signed-in
Contractor verification passed; Project Manager/Admin, revocation and
archived-project session checks remain pending.

## Documentation

Project documentation lives in [docs/](docs/), organized into sprint reports,
requirements, diagrams, architecture notes, and UI design. See
[docs/README.md](docs/README.md) for what belongs where.

Documents are added as they are produced during the semester.

## Testing

The frontend has a production build check and a manual drawing-viewer
verification checklist in [frontend/README.md](frontend/README.md). The frontend
uses Node's built-in test runner and the backend uses it through tsx; run the
commands in the respective READMEs. See
[tests/README.md](tests/README.md).

## Setup Instructions

### Getting the repository

```bash
git clone https://github.com/ayodeja1/CMSC-447-Team-10.git
cd CMSC-447-Team-10
```

### Running the application

Full steps (environment, migrations in order, seed, run, tests) are in
[docs/SETUP.md](docs/SETUP.md). The backend runs with `npm --prefix backend run dev`
and the frontend with `npm --prefix frontend run dev`.

### Environment configuration

Configuration lives in `backend/.env`, which is git-ignored; variable names are
in `backend/.env.example`. Only the Supabase **publishable** key is used. Never
commit credentials, and never use a service-role or secret key.

## Git Workflow

```
main
  |
  v
individual feature branches
  |
  v
commits
  |
  v
pull request
  |
  v
team review
  |
  v
merge
```

- Use separate branches for development
- Do not push directly to main
- Open a pull request when a feature is ready
- Review and test changes before merging

Developers should not normally work directly on `main`. Treat `main` as the
branch that should always be in a working state.

Branch naming follows `yourname/scope-short-description`, for example:

```
rukvith/sprint1-frontend
teammate-name/sprint1-feature-name
```

Full details, including commit message conventions and review expectations, are
in [CONTRIBUTING.md](CONTRIBUTING.md).

## Sprint Status

### Sprint 1 - in progress

| Item | Status |
| --- | --- |
| Repository structure | Complete |
| `.gitignore` | Complete |
| Team Git workflow documentation | Complete |
| Project-wide README | Complete |
| Frontend framework selection | React + Vite for initial implementation |
| Drawing viewer | Initial PDF/image viewer implemented in `frontend/` |
| Backend framework selection | Pending team decision |
| Database | Supabase PostgreSQL; SCRUM-14 migration deployed; Contractor JWT verified |

### Open team decisions

The following affect everyone and need to be agreed on as a team:

1. Backend framework and language
2. Deployment platform
3. Authentication approach

Record decisions in this README once they are made.

### Repository administration

Branch protection on `main` has not been configured. Enabling "Require a pull
request before merging" in the repository settings requires admin access and
must be done by the repository owner.
