# SCRUM-53 review handoff

## Current deliverable

Frontend ticket interactions are implemented on a separate SCRUM-53 branch
for publication and review. The role preview is not production authorization.
The ticket-placement dependency is tracked separately under SCRUM-52.

The provisional policy for team review is:

- Viewer reads ticket details, progress and comments.
- Member creates tickets, comments and updates open ticket progress.
- Admin additionally edits ticket details, closes tickets and reopens closed tickets.
- Closed tickets cannot have their progress changed by a member.
- Comments remain available to members and admins on closed tickets.

The role selector is visibly labeled as a local preview. These roles have not
been agreed in the Jira ticket, which previously contained only a title.
Review should confirm the role names and the intended actions.

## Acceptance checks completed

- Role-dependent controls match the shared mutation policy.
- Direct reducer actions are denied for viewer, missing and unknown roles.
- Members cannot edit details, close tickets or reopen closed tickets.
- Admin edits preserve ticket ID, page and drawing coordinates.
- Comment text and edited details are validated; Cancel preserves the original.
- Comments/status changes affect only the target ticket.
- Page navigation preserves page-specific tickets and their interactions.
- Role changes preserve saved data and clear unsaved drafts.
- File switching clears temporary ticket state, including comments.
- Production build and all 16 unit tests pass.

Manual browser checks include member comments/progress, viewer read-only access,
admin editing/closure/reopening, closed-ticket restrictions, cancelled edits and
the production status flow. Additional edge checks are recorded in Jira.

## Account integration dependency

SCRUM-14, “Enforce role based permissions,” is separately tracked in Jira and
is In Progress as of October 26, 2026, but still has no description of roles
or allowed actions. The separate save-data branch now contains an Express /
Supabase ticket-creation API. Account creation is also separately tracked.

This frontend work must not be represented as completed account authorization.
A browser-selected role, including the role on a reducer action, is untrusted.

The account/API implementation must:

1. Establish an authenticated session and obtain the user's project membership
   and role from trusted server records.
2. Authorize every ticket read and mutation for that project/drawing/ticket.
   Never use a role, author identity or project membership submitted by a client
   as proof of access.
3. Enforce the team-approved action policy on the server, validate inputs there
   and preserve immutable ticket identity/location fields on details edits.
4. Return the authoritative ticket state; use the authenticated identity as
   comment author. The current “Member/Admin (preview)” labels are not identities.
5. Remove the preview selector from the authenticated product flow. Missing,
   expired or revoked sessions must not retain permission to mutate.
6. Verify denied operations leave data unchanged, including forged roles,
   cross-project access and revoked membership.

Persistent ticket data is separate work. Current tickets, status and comments
are temporary and clear on reload/file replacement. No backend technology,
account roles, real users or credentials were introduced by this task.

## Review disposition

Ready for frontend interaction review, with account integration explicitly
pending. Keep Jira In Review rather than Done until the team accepts the scope
and resolves the authorization dependency. Keep this branch unmerged until the team confirms the policy and account
authorization is integrated or the frontend-only review scope is accepted.


## Latest backend compatibility check

Reviewed the save-data branch at commit d5da655 without modifying it.

- Its only ticket route is POST /api/tickets. It verifies a Supabase bearer
  session and inserts using the authenticated user's ID and RLS.
- No session-role response or trusted project-membership lookup is implemented
  in that branch. No status, details-update, comments or ticket-read route is
  exposed. No membership/RLS migration is included for this client to verify.
- Its payload uses revision_id, page_no, x_norm and y_norm. Integration needs a
  real saved revision ID and server ticket ID; local sequential pin numbers
  are not database IDs and must not be submitted as such.
- Its validation allows titles up to 120 characters and requires a nonblank
  description up to 4,000 characters. The agreed viewer scope allows titles up
  to 150 characters and optional descriptions up to 2,000 characters. The team
  needs one consistent API contract before wiring create or edit requests.
- Do not send a preview role as proof of account access, manufacture revision
  IDs, or treat local preview comments as authenticated authorship.

Backend handoff needed: a trusted session/project-role source, an agreed ticket
response/validation contract, authorized ticket reads, status/details mutations,
and comment create/read operations. Each operation must enforce membership and
the team-approved role matrix. Real session/RLS integration tests can run once
those interfaces and test fixtures are available.

Frontend review disposition is unchanged: interaction implementation complete
for review; authenticated end-to-end authorization pending the separate account
and permission implementation. No additional UI feature or backend schema was
invented to mask that dependency.
