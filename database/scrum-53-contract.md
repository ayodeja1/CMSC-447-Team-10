# SCRUM-53 observed Supabase contract and release checks

Read-only dashboard inspection of SiteSync on October 26, 2026 confirmed the
structure below. No migration, role assignment, policy or data change was made.
The backend release gate stays false until live account/RLS tests pass.

## Existing identity and membership model

- roles: role_id UUID PK and name; rows Contractor, Project Manager, Admin.
- users: user_id UUID PK/FK to auth.users.id, role_id FK to roles.role_id,
  is_active boolean, email and display_name.
- project_memberships: composite PK (project_id, user_id), added_at. The inspected
  table had no rows.
- drawings: drawing_id UUID PK, project_id FK, title.
- drawing_revisions: revision_id UUID PK, drawing_id FK, revision_no, page_count,
  storage_key, mime_type, size_bytes, uploaded_by and created_at.

The adapter verifies Auth identity, looks up the active application profile,
then resolves revisions through current project memberships. It does not trust
JWT/user-editable role metadata. A global role alone grants no project access,
including for Admins. Dashboard organization membership is distinct from
application-user/profile/project membership.

No hypothetical membership table or metadata map is needed. Keep provisioning
in the existing trusted account-management process.

## Existing tickets and comments

tickets has ticket_id as UUID PK, not id. It includes revision_id, page_no,
x_norm/y_norm numeric(7,6), title varchar(120), description varchar(4000),
status, creator_id, assignee_id, due_date, created_at and updated_at.

Both title and description are nonblank. Coordinates are bounded 0–1; pages
are positive. creator_id/assignee_id reference users.user_id, and revision_id
references drawing_revisions.revision_id. The stored ticket_status enum is:

    Open | In Progress | Review | Complete

comments has comment_id UUID PK, ticket_id FK to tickets.ticket_id, author_id FK
to users.user_id, body varchar(2000) nonblank, and created_at. It has no
author_role column. The API uses users.display_name for labels when readable,
otherwise “Project participant”; it does not fabricate historical roles.

The account API matches these names/constraints and validates the drawing's
page_count. Local preview preserves its original optional-description behavior
because it does not write to this database.

## Observed RLS state and proposed workflow

The original inspection found RLS enabled and no policies. On 2026-10-27 the
user authorized applying SCRUM-14. Its 11 policies, seven helpers and update
guard are deployed and role-smoke-tested in a rollback-only transaction. No
application accounts or project data exist yet. Do not disable RLS or switch
to a service-role key.

Proposed operation rules, still requiring team confirmation:
- Contractors read/comment/update progress only on their assigned tickets.
  They can use Open/In Progress/Review but cannot create/edit/Complete/reopen.
- Project Managers and Admins create, edit and review/complete/reopen tickets
  within projects where they have membership.

The separate permission work needs to enforce these rules at the database too:
- Deny anonymous, inactive, unassigned-project and unknown-role access.
- Permit necessary self-profile/role/membership/drawing-revision reads without
  exposing other people's private profile fields.
- Scope Contractor reads and writes by assignee_id = auth.uid().
- Derive creator_id and author_id from auth.uid(); reject forged identities.
- Keep ticket identity, revision, location, page and creator immutable on update.
- Limit progress transitions and details editing by the approved role matrix.
- Prevent users changing their own role, activity flag or project membership.
- Deny subsequent operations after membership/profile revocation.
- Preserve completion against stale updates and enforce archived-project rules.
- Restrict comment writes/reads to accessible tickets; this feature exposes no
  comment edit/delete or ticket assignment endpoint.

The SCRUM-14 branch is now integrated here. See [deployment evidence](README.md)
for the installed migration and limits of the live checks. Real signed-in API
verification remains gated.

## Live tests still needed

Provision disposable Auth/profile/project-membership accounts through the
trusted owner workflow. With two projects, verify allowed/denied API and direct
Supabase operations, inactive users, forged authors/roles, wrong-project and
wrong-assignee access, expired sessions, revocation and concurrent completion.

Verify the stored ticket/comment shapes and optional readable author labels,
then explicitly enable TICKET_AUTHORIZATION_READY only after the checks pass.
Local HTTP fixtures validate code paths, not the live database's authorization.
