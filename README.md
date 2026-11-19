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

These are the planned scope of the system, not features that currently exist.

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

| Member | GitHub | Documented contributions |
| --- | --- | --- |
| Rukvith Reddy Challa | `rukvith21` | Repository structure, frontend |
| Ayodeji Adesina | `ayodeja1` | Repository creation; ticket-save API (SCRUM-54); UI documentation (SCRUM-108) |
| Zakari James | Not recorded | UI/auth design tasks (SCRUM-6, SCRUM-13) |

## Repository Structure

```
CMSC-447-Team-10/
├── .github/              Pull request and issue templates
├── frontend/             React drawing viewer
├── backend/              Server application and API (reserved)
├── database/             Schema, migrations, seed data (reserved)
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
The [UI Design Document (Version 2)](docs/ui-design/README.md) is indexed in GitHub;
the shared working document remains in Google Drive.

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

Run the initial drawing viewer from the frontend directory:

```bash
cd frontend
npm install
npm run dev
```

Open the URL printed by Vite. Select **Upload drawing** to preview a local PDF
or image. Files stay in the browser and are not persisted after reload.
Run `npm run build` in `frontend/` to check the production build.

### Environment configuration

When the project needs configuration such as database connection details or
API keys, those values go in a local `.env` file, which is ignored by
[.gitignore](.gitignore). Variable names are documented in `.env.example`.
Never commit credentials.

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

### Sprint 1 - historical snapshot

This section records earlier setup work, not the current sprint. See the Jira Sprint 3 board for ongoing work.

| Item | Status |
| --- | --- |
| Repository structure | Complete |
| `.gitignore` | Complete |
| Team Git workflow documentation | Complete |
| Project-wide README | Complete |
| Frontend framework selection | React + Vite for initial implementation |
| Drawing viewer | Initial PDF/image viewer implemented in `frontend/` |
| Backend framework selection | Express + TypeScript present in backend scaffold; integration review pending |
| Database | Supabase PostgreSQL; SCRUM-14 migration deployed; Contractor JWT verified |

### Current implementation and verification work

The following Jira tasks remain open; these are **not** delivered features:

1. [SCRUM-104 — Deploy the frontend and Express server](https://umbc-team-soft-engineering-447.atlassian.net/browse/SCRUM-104)
2. [SCRUM-105 — Review RLS policies against the permission matrix](https://umbc-team-soft-engineering-447.atlassian.net/browse/SCRUM-105)
3. [SCRUM-106 — End-to-end role verification](https://umbc-team-soft-engineering-447.atlassian.net/browse/SCRUM-106)

Keep architecture decisions and actual implementation status in the README as the project evolves.

### Repository administration

Branch protection on `main` has not been configured. Enabling "Require a pull
request before merging" in the repository settings requires admin access and
must be done by the repository owner.
