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

Read-only inspection showed RLS enabled but no policies on the relevant tables,
and the project_memberships table was empty. This is now the concrete live
blocker, rather than the earlier organization-access issue.

TICKET_AUTHORIZATION_READY stays false. No database policy, table, user,
membership, permission, credential or project setting was changed. No role was
granted. The separate permission work must supply approved RLS and application
test accounts, followed by live allowed/denied staging tests.

Keep Jira In Review and the pull request draft/unmerged until those tests and
the proposed action matrix are accepted. Fixture passes are not live Supabase
authorization verification.

See [backend setup](../backend/README.md) and
[observed schema/release checks](../database/scrum-53-contract.md).
