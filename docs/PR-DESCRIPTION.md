## SiteSync: full application, ready to go live (`feature/full-app` → `main`)

This branch takes SiteSync from the Sprint 2 prototype to a complete,
deployable app. Every permission is enforced twice: in the Express API and in
Postgres Row Level Security. No service-role key is used anywhere.

### Phases

| Phase | Delivered |
|---|---|
| 1 Routing and shell | React Router, sidebar and top bar, route guards, 403 and 404 pages |
| 2 Accounts | Sign-in, sign-up with Pending approval, forgot/reset password, Settings |
| 3 Admin (S9) | Approvals and roles, deactivation, projects and members, trigger-written audit log |
| 4 Projects and sheets | Sheets by discipline; drawing revisions in a private bucket (type, size and signature checks) |
| 5 Workspace | Viewer from Storage, revision selector, saved markups with layers, anchored pins |
| 6 Tickets | Assignment and due dates (BR-07), overdue (BR-08), history, All tickets, My Tasks, photo and video media |
| 7 Reports and more | PDF punch list export, documents, notifications, Help |
| 8 Seed and docs | Idempotent Harbor House seed, setup guide, per-role checklist |

### Go-live tasks (this round)

- **Pre-live audit** ([docs/PRE-LIVE-AUDIT.md](docs/PRE-LIVE-AUDIT.md)): fixed
  three bugs. A `CLIENT_ORIGIN` with a trailing slash rejected every write;
  confirmation-email redirects fell back to the Supabase Site URL when
  `CLIENT_ORIGIN` was unset; SCRUM-57 could not be re-run. Added schema contract
  tests that check every select column, `!fk` embed name, bucket and enum
  against the real schema.
- **SCRUM-105 RLS review** ([docs/RLS-REVIEW.md](docs/RLS-REVIEW.md)): a per-role
  matrix for every table and bucket, measured by tests. Fixed G-1 (unapproved
  users could read their stale memberships) and G-2 (a document's file could
  be deleted while its row remained) in `20261128_p8_rls_review.sql` (+ rollback).
- **SCRUM-65, 66, 85, 90, 86–89** ([docs/JIRA-EVIDENCE.md](docs/JIRA-EVIDENCE.md)):
  added the missing tests and fixed two live-only Auth cases (a duplicate
  sign-up hidden by email confirmation, and sign-in before confirming).
- **Known gaps:** the ticket description is optional (DV-08,
  `20261129_p9`). Report retention after 30 days uses an Admin-only
  `expired_reports()` (`20261130_p10`), `npm run cleanup:reports`, and a daily
  workflow.
- **SCRUM-104 deployment** ([docs/DEPLOY.md](docs/DEPLOY.md)): one Render service
  serves the SPA and the API from one origin (`render.yaml`), so the
  `SameSite=Strict` cookie works without CORS. Adds the CI workflow.
- **SCRUM-106 / SCRUM-71** ([docs/E2E-TEST-SCRIPT.md](docs/E2E-TEST-SCRIPT.md)):
  per-role numbered test script, the two-device save and reload test, and a
  5-minute demo.
- **SCRUM-107** ([README.md](README.md), [docs/SRS-SDD-UPDATES.md](docs/SRS-SDD-UPDATES.md)):
  final README and the list of SRS and SDD changes, with replacement text.

### Tests

| Package | Tests | Build |
|---|---|---|
| database | 74 passing | 12 migrations apply; 10 roll back and reapply |
| backend | 70 passing | `tsc --noEmit` clean |
| frontend | 30 passing | Vite build OK |

The tests use local fakes (PGlite, an in-memory gateway, a mock Supabase
server). Live verification is in [docs/E2E-TEST-SCRIPT.md](docs/E2E-TEST-SCRIPT.md).

### Before merging or deploying

Apply migrations 2–12 in order (SCRUM-14 is already live), set the Supabase
redirect URLs, and follow [docs/DEPLOY.md](docs/DEPLOY.md). See
[docs/TODO-FOR-HUMAN.md](docs/TODO-FOR-HUMAN.md).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
