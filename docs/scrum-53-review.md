# SCRUM-53 review handoff

## Implemented integration

This draft extends the published SCRUM-54 Express/TypeScript/Supabase scaffold
without changing that branch. It adds account sessions and ticket APIs, plus
a connected frontend mode. Main is unchanged.

Local preview remains a separate, explicitly labeled mode. Account mode signs
in an application Auth user, chooses an authorized drawing revision, loads
server tickets and sends permitted creation, details, status and comment changes
to the server. It never uses the preview role as account authority or silently
falls back to local saves. Failed creates preserve drafts; revoked access
clears account data. Late responses cannot change another drawing/context.

## Actual project findings

The user's Supabase invitation now exposes SiteSync. Read-only inspection
confirmed Contractor, Project Manager and Admin roles; users.role_id/is_active;
project_memberships; drawings/drawing_revisions; tickets.ticket_id; comments.body;
and the Open/In Progress/Review/Complete enum.

The adapter was revised to those actual tables, IDs and enums. Account details
match the existing title limit of 120 and required description limit of 4,000.
No assumed app_metadata role contract or new comments table is used.

The server verifies Auth identity and re-reads the current application role,
activity and project membership. Contractors are scoped to assigned tickets;
managers/admins have the proposed review/edit/complete workflow within their
projects. This action matrix is conservative review code pending team agreement;
the role names and database structure themselves are observed facts.

## Verification

- 23 frontend tests pass, including shared role rules, response validation,
  duplicate/invalid IDs, drawing isolation and stale-response rejection.
- 11 backend HTTP/session/adapter tests pass, covering missing/expired access,
  Contractor assignment, manager/admin workflow, forged fields, real field
  limits/page counts, cookie/origin protection, throttling, expiry, current
  database membership and raw status/column mapping.
- Frontend production build and backend TypeScript check pass.
- Production browser fixture checks pass for manager creation, failed save/retry
  with draft preservation, required description/title limits, Contractor-only
  assigned data/progress/comments and manager completion. Earlier integration
  checks also covered admin edits, reload, sign-out and revoked-access clearing.
- The real backend with configuration explicitly absent remains unavailable;
  it never reports a successful account save.
- All browser fixture data is disposable/in-memory and never contacts Supabase.

## Remaining live gate

SCRUM-14 is now deployed with user authorization. All 11 policies, seven helper
functions and the update guard were verified on the real project. Database
role smoke tests passed using synthetic rows inside a rolled-back transaction;
no test accounts or project data remain. Ten read-only live API denial checks
also pass. The local backend now has ignored configuration using only the
existing publishable key.

The saved TICKET_AUTHORIZATION_READY setting stays false. One confirmed dedicated
test account is provisioned as Contractor in an isolated project, with one local
test revision and two owner-seeded tickets. The real signed-in role sequence now
passes 50 HTTP assertions with one JWT: Project Manager 14, Admin 10, restored
Contractor scope 9, and Contractor workflow 17. The account is confirmed restored
to Contractor after the temporary elevation.

The current Jira status was observed as Done on 2026-10-27 and was preserved;
its description now explicitly records the remaining live integration checks.
Keep the pull request draft/unmerged and the saved account gate false while the
remaining owner-only archive, membership-revocation and verified unshared-project
checks are explicitly outside this completed sequence.

The user approved the isolated three-role test setup. Public Auth settings show
email signup confirmation enabled, so usable test accounts cannot be created
through automated signup without their inbox confirmation. Account passwords
must be entered directly by the user in the dashboard. No authentication
protection was disabled and no new test signup or permanent role grant was made.

See [backend setup](../backend/README.md) and
[observed schema/release checks](../database/scrum-53-contract.md).

## Test-account setup continuation

The user confirmed the account shown in the dashboard and approved its Contractor
test role/project membership. Provisioning checked the exact confirmed Auth
identity and refused to overwrite an existing profile or duplicate the test
project. The account has one project membership. The PDF stays local, matching
the existing account-mode design; its revision uses an explicit local-review URI,
not a claimed Supabase Storage upload. See sprint2-live-test-checklist.md.

A specifically approved temporary cycle through Project Manager and Admin was
completed inside the sole isolated project. The role was restored to Contractor
and verified by both the dashboard row and the live API. Passwords remain private
and are not recorded.

## Real session results and current handoff

Real Contractor sign-in, assigned-only loading, progress/comment saves, readable
author joins and persistence after reload passed in the production viewer.
Using one real JWT, the authenticated API/RLS harness passed Manager creation,
edit and completion; Admin edit, comment, completion and reopen; immediate
Contractor restoration and revoked elevated actions; and the assigned Contractor
progress/comment workflow. That is 50 HTTP checks across the four phases. Browser
sign-out and the separate API session sign-out both cleared access.

The optional harness is backend/test/live-role-check.mjs; it holds credentials
in memory, uses a publishable key plus the real user JWT for assertions, and
never changes roles itself. It reports the exact PostgREST table, filter and
attempted column names on an unexpected status. The unshared control fixture was
not owner-verified, and real membership-revocation/project-archive phases were
not run. Those limits do not invalidate the tested single-project role matrix,
but they remain reasons to keep the saved release gate false. See the live
checklist for exact limits.
