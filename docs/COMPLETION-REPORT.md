# SiteSync completion report (`feature/full-app`)

Updated 2026-12-01, after the go-live tasks. All work is committed on the local
branch `feature/full-app`. **It is not pushed:** the working copy has no git
remote and `gh` is not installed (see TODO-FOR-HUMAN §1). Nothing was run
against the live Supabase project.

## What was built

| Phase / task | Delivered |
|---|---|
| 1 Routing and shell | React Router; sidebar (project switcher, role-filtered links, unread badge, user card); top bar; guards to /signin, /pending and the 403 page; 404 |
| 2 Accounts | Sign-in, sign-up (Pending), forgot/reset password, Pending page, Settings |
| 3 Admin (S9) | Approve/deny, roles, deactivate; create/archive/restore projects; members; audit log written by triggers |
| 4 Projects and sheets | Sheets by discipline; revisions in a private bucket with type, size and signature checks; signed URLs |
| 5 Workspace and markups | Storage-backed viewer, revision selector, saved markups with layers, anchored pins |
| 6 Tickets | Lifecycle, assignment (BR-07), overdue (BR-08), comments, history, All tickets, My Tasks, media |
| 7 Reports and more | PDF export (stored), documents, notifications, Help |
| 8 Seed and docs | Idempotent Harbor House seed; SETUP, checklist, DECISIONS |
| Pre-live audit | 3 bugs fixed (origin normalization, redirect URLs, re-runnable SCRUM-57), deployment issues handled in `render.yaml`, schema contract tests (`docs/PRE-LIVE-AUDIT.md`) |
| SCRUM-105 | Measured RLS matrix; gaps G-1 and G-2 fixed in `20261128_p8` (+ rollback) (`docs/RLS-REVIEW.md`) |
| SCRUM-65/66/85/90/86–89 | Missing tests added; two live-only Auth bugs fixed; evidence in `docs/JIRA-EVIDENCE.md` |
| Known gaps | Optional description (DV-08, `20261129_p9`); 30-day report retention (`20261130_p10`, script, daily workflow) |
| SCRUM-104 | Single-origin Render deploy (`render.yaml`), optional `frontend/vercel.json`, CI workflow, `docs/DEPLOY.md` |
| SCRUM-106/71 | `docs/E2E-TEST-SCRIPT.md`: per-role script, two-device test, 5-minute demo |
| SCRUM-107 | README rewritten; `docs/SRS-SDD-UPDATES.md` with replacement text |

## Final test and build results

| Package | Tests | Build |
|---|---|---|
| database | **74 passed**, 0 failed | 12 migrations apply cleanly; 10 roll back and reapply |
| backend | **70 passed**, 0 failed | `tsc --noEmit` clean |
| frontend | **30 passed**, 0 failed | Vite build succeeds |

The production bundle was also booted locally exactly as `render.yaml` runs it.
`/health` answered, deep links served the SPA, and the session cookie was
`Secure; SameSite=Strict`. The tests use fakes (PGlite, an in-memory gateway,
a mock Supabase server). The app has **not** yet been clicked through against
the real Supabase project.

## Migrations to run (SQL Editor, as owner, in order)

1. `20261026_scrum14_ticket_permissions.sql` (already live; skip)
2. `20261027_scrum57_plan_member_removal.sql` (safe to re-run)
3. `20261120_scrum63_signup_profiles.sql`
4. `20261122_p2_profile_self_update.sql`
5. `20261123_p3_admin.sql`
6. `20261124_p4_sheets_storage.sql`
7. `20261125_p5_markups.sql`
8. `20261126_p6_tickets.sql`
9. `20261127_p7_documents_notifications.sql`
10. `20261128_p8_rls_review.sql`
11. `20261129_p9_ticket_description_optional.sql`
12. `20261130_p10_report_retention.sql`

## Still simplified

- The report PDF has no drawing-excerpt image (it would need server-side PDF
  rendering).
- Sessions are in memory: a restart or free-tier sleep signs users out, and a
  session lasts at most one hour.
- No realtime: the notification badge polls every minute.
- Media cannot be deleted. HEIC thumbnails depend on the server's image library.

## What's left for you, in order

1. **Push and open the PR.** Use the exact commands in TODO-FOR-HUMAN §1.
   `docs/PR-DESCRIPTION.md` is the PR body. Check that CI passes on GitHub.
2. **Apply migrations 2–12** in the Supabase SQL Editor (TODO §2).
3. **Seed and test locally.** Run the seed and seed drawings, then work through
   `docs/E2E-TEST-SCRIPT.md` §1–7 on `http://127.0.0.1:5173`.
4. **Merge the PR, then deploy** with `docs/DEPLOY.md`: Render Blueprint, the
   three environment variables, and the Supabase Site URL and Redirect URLs.
5. **Verify production** (DEPLOY.md §4), then run E2E §8, the two-device test
   (SCRUM-71).
6. **Add the retention secrets** to GitHub and run the workflow once as a dry
   run (TODO §5).
7. **Paste the Jira evidence** from `docs/JIRA-EVIDENCE.md` into
   SCRUM-65/66/85/90/86–89, after confirming the 86–89 split. Close SCRUM-104
   to SCRUM-107 and SCRUM-71 with links to the docs.
8. **Update the final SRS and SDD** using `docs/SRS-SDD-UPDATES.md`, and check
   the BR/FR wording in `docs/RLS-REVIEW.md` against them.
9. **Finish the README:** team handles and roles, and screenshots.
10. **Rehearse the 5-minute demo** (E2E script, last section). Wake the Render
    service a minute before presenting.
