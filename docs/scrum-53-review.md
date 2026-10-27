# SCRUM-53 integration review

## Current implementation

The role-interaction branch now includes the published SCRUM-54 backend
scaffold as a dependency, extended with account sessions and ticket APIs.
The original SCRUM-54 branch is unchanged. Main has not been modified.

Two clearly separated frontend modes are available:

- Local preview: disposable tickets and a visibly labeled role selector.
- Account tickets: sign-in, assigned drawing selection and server-backed ticket
  reads, creation, details editing, status changes and comments. Account mode
  never uses the preview role as authority or silently saves locally on failure.

Viewer reads. Member creates/comments/updates open progress. Admin additionally
edits details, closes tickets and reopens them. This remains a proposed role
matrix for team review.

The server freshly verifies the Supabase user and obtains an admin-managed,
revision-scoped role. It rejects client roles/authors and immutable fields,
checks cookie-request origins, limits sessions/sign-in attempts, and returns
conflicts for stale status writes. Browser JavaScript receives an opaque
HttpOnly cookie instead of a Supabase token. Role policy is shared across
client and server to avoid rule drift.

## Verification completed locally

- 22 frontend tests pass, including API response validation, wrong-drawing
  rejection, invalid/duplicate IDs, no local success fallback and stale-response
  context invalidation.
- 11 backend HTTP/session/adapter tests pass, including denied/forged access, role rules,
  current role lookup, stale writes, origin protection, throttling and expiry.
- The actual Supabase adapter is also checked against a local HTTP stub for caller-token forwarding, current roles, scoped queries, stale-write conflicts and sanitized storage errors.
- Frontend production build and backend TypeScript check pass.
- Production browser preview with an isolated in-memory API fixture passes
  member save/comment/progress, viewer read-only access, admin edit/closure,
  closed-ticket restrictions, data reload, failed save/retry with draft
  preservation, sign-out and revoked-access clearing.
- The real backend with credentials explicitly absent shows an unavailable
  account service and keeps account ticket creation disabled.
- The fixture has been stopped after verification and never contacts Supabase.

## Remaining live integration requirements

The Supabase organization invitation has not yet exposed the team's project
to the user. The real schema, policies and test-account roles cannot be
verified from this checkout. Nothing has been applied to the remote database.

The new adapter proposes app_metadata.revision_roles as its trusted role
source. That contract and the provisional role matrix need team confirmation.
The expected ticket/comments fields and required database-level permissions
are in [the database contract](../database/scrum-53-contract.md).

Storage requests are gated off by default until that setup is reviewed and
tested. A publishable key alone must not enable unreviewed database access.
No migration, permission grant, real test-account provisioning or schema
change was performed.

Keep this work In Review and the pull request draft/unmerged until a live
staging run confirms the schema/RLS and role contract. Local fixture results
must not be reported as live Supabase authorization verification.

See [backend setup](../backend/README.md) for routes, local configuration and
test commands. Subsequent loading/save tasks can reuse this adapter after
the agreed storage contract is in place.
