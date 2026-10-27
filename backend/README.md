# Account-connected ticket API (SCRUM-53 draft)

This branch extends the Express / TypeScript / Supabase scaffold published in
SCRUM-54. That branch is unchanged. SCRUM-14 policies were applied with user
authorization on 2026-10-27. Real single-project role tests pass; account mode
remains gated pending the owner-only archive/membership/control-project checks.

## Local setup

From the repository root:

    npm --prefix backend ci
    cp backend/.env.example backend/.env
    npm --prefix backend run dev

Configure a Supabase project URL and publishable key locally. Secret and
service-role keys are rejected. Keep TICKET_AUTHORIZATION_READY=false until
the team's database policies and application-user access are reviewed and
tested. Default frontend origin is http://127.0.0.1:5173; use that exact host
with Vite's /api proxy. For the production preview use CLIENT_ORIGIN set to
http://127.0.0.1:4173. The backend binds to loopback by default.

Application sign-in is for an existing Supabase Auth user linked to public.users,
not a Dashboard collaborator login. Account creation remains separate work.

## Observed project schema

Read-only dashboard inspection found users -> roles and project_memberships,
drawings -> drawing_revisions, tickets and comments. The stored role names are
Contractor, Project Manager and Admin. The adapter now uses those tables instead
of a hypothetical app_metadata role map.

On every request the API verifies the Supabase user, then reads the current
application profile, is_active flag, role and project memberships. It obtains
drawing revisions only from those projects. Admin has no membership bypass.
Missing/inactive profiles, unknown roles and absent memberships deny access.

The proposed workflow for team review is:
- Contractors read/comment/update progress only on tickets assigned to them.
  They cannot create, edit details, or complete/reopen tickets.
- Project Managers and Admins create/edit/comment and review, complete or reopen
  tickets within their projects.
- Preview Viewer/Member roles remain local aliases and cannot authorize API calls.

Database status values Open, In Progress, Review and Complete map to stable
internal values open, in_progress, ready_for_review and closed. Ticket details
use the observed 120-character title and required 4,000-character description.
Comments use comments.body with a 2,000-character limit. creator_id and
author_id always come from the authenticated user. Author labels come from
the existing users.display_name join when permitted; no historical role is
fabricated for stored comments.

## Routes

- POST /api/session: email/password sign-in, opaque HttpOnly/SameSite=Strict cookie.
- GET /api/session: current user and authorized drawing revisions/page counts.
- DELETE /api/session: revoke the local server session and expire the cookie.
- GET /api/revisions/:revision/tickets: assigned/project-scoped ticket loading.
- POST /api/tickets: manager/admin creation, including revision page-count validation.
- GET /api/tickets/:id: authorized ticket read.
- PATCH /api/tickets/:id: permitted details/status changes only.
- POST /api/tickets/:id/comments: authorized comments with server-derived authors.

Bearer tokens remain supported for API clients. Cookie mutations require the
configured Origin. Production cookies are Secure and require HTTPS. Responses
are not cached; login attempts and session capacity/lifetime are bounded.
Supabase tokens/passwords are not returned to browser JavaScript or logged.
Sessions are process-local; multiple production instances require a shared store.
Status writes compare the previously read status to avoid overwriting a
concurrent manager/admin completion.

## Live release gate

SCRUM-14's reviewed migration is deployed: 11 policies, seven private helpers
and one update guard, with RLS enabled on eight scope tables. Transaction-only
role smoke checks passed and left no synthetic users/data behind. A dedicated confirmed test account has now been provisioned as Contractor in
one isolated project, with one local-file revision and two owner-seeded tickets.
The assigned ticket is visible; the unassigned control ticket is hidden. Real
browser sign-in, persistence and sign-out pass. One real JWT also passed the
temporary Manager, Admin, restored Contractor and Contractor workflow sequence.

The local backend uses the existing project URL/publishable key in ignored
`backend/.env`; `TICKET_AUTHORIZATION_READY` remains false. Do not disable RLS or
use a service-role key. Dashboard organization membership does not provision an
application login. Create dedicated test accounts through the trusted account
workflow, provision their profiles/project memberships and a test drawing, then
verify the connected frontend and direct API under each role before enabling
account mode. See [database deployment results](../database/README.md) and
[the observed database contract](../database/scrum-53-contract.md).

Read-only network denial checks (from backend/ with local configuration):

    npm run check:live-denials

All ten pass against SiteSync: anonymous reads on eight scope tables are denied,
invalid Auth tokens are rejected, and the helper schema is not exposed. These
checks never create users, sign in, or log keys/row data. The local HTTP server
also rejects missing/invalid sessions and foreign-origin login requests.

Lists refuse drawings exceeding 500 tickets instead of silently truncating.
Pagination can be added in the subsequent loading work.

## Verification

    npm --prefix backend test
    npm --prefix backend run build

Eleven HTTP/session/adapter tests cover missing/expired access, assigned
Contractor restrictions, manager/admin changes, forged fields, observed field
limits, page counts, origin checks, rate limiting, expiry, current database
memberships and raw schema/status mappings.

Disposable browser fixture (never imported by the production entry point):

    NODE_ENV=test SCRUM53_BROWSER_FIXTURE=1 backend/node_modules/.bin/tsx backend/test/browser-fixture.ts

It binds only to 127.0.0.1:3001 and expects the production preview at port 4173.
Fake accounts are contractor/manager/admin at example.test with password
browser-test-password. These are test-only values and use in-memory data,
never Supabase. Both explicit environment settings are required. Stop after use.

Fixture results do not prove live Supabase/RLS behavior. Live staging tests
remain necessary after policies and assigned application accounts are available.

References:
- [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser)
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Opt-in authenticated live verification

`npm run check:live-roles` reads SCRUM53_TEST_EMAIL and SCRUM53_TEST_PASSWORD
from the process environment, immediately removes those environment entries,
and signs in using a publishable key. Never put test credentials into a committed
file or command example. It mutates only the labelled f530... test fixtures.
Commands on stdin: contractor, manager, admin, restored, revoked, archived, quit.
The same real JWT is used across phases to check current database authority.
The owner must separately apply the approved role/membership/archive phases and
ensure Contractor membership/unarchived state is restored on success or failure;
the test user cannot change its own role. Quitting signs out the API session.

Set SCRUM53_CONTROL_FIXTURE_CONFIRMED=true only after an owner query verifies
the unshared control exists. Without that, foreign-ID denial results are not
evidence of existing cross-project isolation. The completed same-JWT sequence is:
Project Manager 14 HTTP checks, Admin 10, restored Contractor 9 and Contractor
workflow 17 (50 total). Browser progress/comments, reload persistence and logout
also pass, and the test profile is restored to Contractor. Real membership-
revocation and archived-project phases, plus verified existing cross-project
isolation, remain pending; keep the saved release gate false until those are run
or formally accepted as follow-up work.
