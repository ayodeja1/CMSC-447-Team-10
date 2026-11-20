# SiteSync database permissions (SCRUM-14)

The team project uses Supabase PostgreSQL. This directory contains the deployed,
transactional permission migration for the existing SiteSync schema. It does not
create the application tables or seed real accounts. The reviewed migration was
applied to the shared SiteSync project with user authorization on 2026-10-27.
Real signed-in Contractor verification passed; the remaining elevated-role and
revocation/archive session checks are listed below.

## Access rules

All access requires an active application profile with a recognized role and
membership of the drawing's project. Admin has no global membership bypass.

- Contractor: read assigned tickets and their comments; update progress on an
  assigned ticket unless it is Complete; add comments to accessible tickets.
- Project Manager and Admin: read project tickets, create Open tickets, edit
  title/description/status, complete and reopen tickets, and add comments.
- Archived projects remain readable; ticket and comment writes are denied.
- Anonymous, inactive, unknown-role and nonmember accounts receive no project
  ticket access. User-editable JWT metadata cannot select an application role.

Ticket identity, drawing position, creator, assignment, due date and creation
time are immutable through this API. Assignment/provisioning is a separate
workflow; new tickets are unassigned. Comment editing/deletion, ticket deletion,
role changes, membership changes, drawing uploads, markups and media receive no
new write access. Authorized colleagues' active display names are readable;
profile email is not granted.

## Files and verification

- `migrations/20261026_scrum14_ticket_permissions.sql`: one-time migration.
- `migrations/20261026_scrum14_ticket_permissions.rollback.sql`: immediate
  rollback to default deny, preserving application data and RLS.
- `migrations/20261120_scrum63_signup_profiles.sql` (+ `.rollback.sql`): SCRUM-63/64
  self sign-up. Adds 'Pending' and 'Denied' roles (neither grants any access).
  An `AFTER INSERT` trigger on `auth.users` creates an active `public.users`
  profile with the Pending role (email lowercased, display name from sign-up
  metadata, trimmed to 80 chars), with or without email confirmation. Users can
  read only their own profile and role, so the app can show their status. An
  Admin approves by assigning a real role, or rejects with 'Denied'. Apply after SCRUM-14; not yet applied to the shared project.
- `tests/signup.test.mjs`: trigger, privilege and rollback tests for SCRUM-63.
- `tests/schema.sql`: disposable schema fixture based on the observed team DDL.
- `tests/permissions.test.mjs`: PostgreSQL role/RLS tests using local PGlite.

Run `npm ci` and `npm test` in this directory. Tests use only invented local
fixtures and no Supabase credentials. They cover direct database access,
cross-project isolation, spoofing, stale completion, archived writes, column
privileges, migration guards and rollback/reapplication. They do not validate
Supabase JWT signatures, PostgREST embeds, Storage policies, multi-connection
races, production load or real account provisioning.

## Review and deployment

1. Review the exact migration with the project owner. Confirm the role matrix
   above and separately audit existing public SECURITY DEFINER functions,
   inherited role privileges, views/RPCs, triggers and exposed API schemas.
2. Verify the live schema still matches the fixture and take a permission/schema
   snapshot through the team's normal backup process. Confirm `sitesync_authz`
   is not in the Supabase exposed API schemas.
3. Obtain approval for the live access change, then execute the complete
   migration once through a trusted owner with BYPASSRLS. RLS stays enabled.
   The transaction aborts on existing target-table policies, prior column
   grants, public SECURITY DEFINER functions, public views/materialized views,
   unsafe application role privileges or an existing helper schema. Investigate
   rather than removing these guards.
4. Test with explicitly provisioned test accounts using their own JWTs and a
   publishable key. Exercise the SCRUM-53 API and actual nested PostgREST reads,
   reject anonymous/cross-project writes, and verify current membership/role
   revocation. Never use a service-role key to bypass the policies.
5. Only then enable SCRUM-53's `TICKET_AUTHORIZATION_READY` gate and consider
   marking the integration complete. No real users or memberships are created
   by this migration; empty membership tables will still produce no drawings.

The helpers live in a private schema, have a pinned empty search path and return
only the caller's role or permission booleans. The update trigger checks immutable
fields even if someone accidentally adds a broad UPDATE grant. Changes by trusted
owners/service roles remain privileged; policies do not constrain database owners.

For immediate rollback before unrelated changes, run the complete rollback file
as the trusted owner. It removes this migration's policies, trigger, helper schema
and grants; it does not restore arbitrary historical grants. RESTRICT dependency
checks cause a transactional failure if unrelated dependencies have appeared.
Keep account mode gated until the deployment is repaired and verified.

## Read-only live preflight (2026-10-27)

The dashboard SQL Editor executed `preflight.sql` inside a READ ONLY transaction
on the team's SiteSync project. Results: all eight expected RLS tables present;
zero public SECURITY DEFINER functions, public views/materialized views, existing
scope policies, existing helper schemas, unsafe app roles, app-role memberships
or scope column grants; migration owner has bypass privileges. The Data API
schema picker showed `graphql_public` and `public` exposed, with no helper schema.
No access settings were changed. These observations can become stale and are not
a substitute for the migration's action-time guards or real account/API tests.

## Authorized deployment and verification (2026-10-27)

The user authorized the live permission migration after reviewing its scope.
The action-time read-only preflight passed, and existing grant/trigger metadata
was saved locally before applying the transaction. The SQL Editor reported
success. A separate catalog query confirmed 11 policies, seven helper functions,
one update guard and RLS still enabled on all eight scope tables.

`verify-deployed.sql` then exercised the installed policies with synthetic
Contractor, Project Manager, Admin and nonmember identities inside a transaction
that ended with ROLLBACK. Assigned progress/comment, manager create/completion,
Admin reopen, Contractor detail/completion denial and nonmember isolation passed.
The follow-up query confirmed zero Auth users, profiles, memberships, projects,
revisions and tickets remained. These are owner-controlled role impersonation
checks, not actual JWT sign-in or PostgREST allowed-operation tests.

The SCRUM-53 live denial probe also passed for all eight anonymous table reads,
an invalid Auth token and the unexposed helper schema. Its backend is locally
configured using the existing publishable key; no service key was used.

## Authenticated Contractor verification (2026-10-27)

A confirmed dedicated Auth account was provisioned as Contractor in one isolated
project with one local-file drawing revision, one assigned ticket and one
unassigned control ticket. It successfully signed in through the application,
loaded only its assigned ticket, saved progress and comments, and reloaded the
persisted status and readable author joins. Browser sign-out cleared ticket data.

A separate real-JWT API/PostgREST harness passed 17 Contractor checks and eight
final scope checks (25 authenticated HTTP checks total). It confirmed successful
assigned progress/comments and denied creation, detail edits, completion,
reassignment and unassigned-ticket access. The API session was signed out. The
account's final verified role is Contractor with one project membership.

Project Manager/Admin real-JWT checks, membership revocation, archived-project
writes and owner confirmation of the proposed unshared control fixture remain
pending. Earlier rollback-only role impersonation checks are separate evidence.
Keep `TICKET_AUTHORIZATION_READY=false` until those checks finish. Do not rerun
the one-time migration; its preflight intentionally refuses existing policies
and helper schema.
