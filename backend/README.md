# Ticket API integration

This branch extends the Express / TypeScript / Supabase scaffold published in
SCRUM-54. The SCRUM-54 branch itself is unchanged. This integration is review
code; it has not been applied to the team's Supabase project.

## Local development

Run from the repository root:

    npm --prefix backend ci
    cp backend/.env.example backend/.env
    npm --prefix backend run dev

Configure the project URL and **publishable** key locally. The application does
not use an administrator/service-role key. The default frontend origin is
http://127.0.0.1:5173; use exactly that host in the browser. Vite forwards /api
to the local backend. For the production preview, set CLIENT_ORIGIN to
http://127.0.0.1:4173. Both servers bind to loopback by default.

Account sign-in is for an existing application user in Supabase Auth, not a
Supabase Dashboard collaborator account. Account creation remains separate work.

## API

- POST /api/session: sign in with email/password; creates an opaque HttpOnly,
  SameSite=Strict cookie. Passwords and Supabase access tokens are not returned
  to browser JavaScript or logged.
- GET /api/session: fresh authenticated user and assigned drawing revisions.
- DELETE /api/session: invalidate this server session and expire its cookie.
- GET /api/revisions/:revision/tickets: read tickets for an assigned drawing.
- POST /api/tickets: create a ticket as a member/admin.
- GET /api/tickets/:id: read a ticket with scoped drawing access.
- PATCH /api/tickets/:id: member progress changes; admin details/closure/reopen.
- POST /api/tickets/:id/comments: member/admin comment, with server-derived author.

Bearer tokens remain supported for API clients. Cookies are checked by the
server; cookie mutations also require the configured Origin. Session cookies
are Secure when NODE_ENV=production; production requires HTTPS. Responses are
not cached. Login attempts are rate-limited, session count/lifetime is bounded,
and a server restart ends its in-memory sessions.

The server calls Supabase getUser for every authenticated request. The proposed
role source is admin-managed app_metadata.revision_roles, scoped by saved
revision UUID. User-editable metadata and client-supplied roles/authors are
never accepted. Missing roles deny access. See the database contract for the
required role map and RLS rules; the team must confirm this contract.

Ticket fields match the frontend: title 1–150 trimmed characters, optional
description up to 2,000 characters, positive page number and normalized x/y.
Status/detail changes use compare-and-swap against the previously loaded status.
A stale write returns a conflict instead of reopening a concurrently closed item.

## Database release gate

TICKET_AUTHORIZATION_READY defaults to false. Ticket storage routes refuse to
query or mutate the live database until an administrator has reviewed and
tested [the database contract](../database/scrum-53-contract.md) and explicitly
enabled the gate. No schema, RLS policy, membership or remote project setting
has been modified by this work. Signing in can be configured independently,
but reading/saving tickets stays unavailable until this gate is enabled.

List responses currently refuse drawings exceeding 500 tickets rather than
silently truncating them. Pagination belongs in the subsequent loading work.
Session storage is process-local; multiple production instances need a shared
session store before deployment.

## Verification

    npm --prefix backend test
    npm --prefix backend run build

Eleven HTTP/session/adapter tests exercise denied access, member/admin behavior, forged
fields, invalid inputs, stale updates, origin checks, login throttling, expiry
and fresh role extraction. Frontend tests run separately.

For disposable browser checks only:

    NODE_ENV=test SCRUM53_BROWSER_FIXTURE=1 backend/node_modules/.bin/tsx backend/test/browser-fixture.ts

The fixture binds to 127.0.0.1:3001 and expects the production preview on port
4173. It uses in-memory data and fake accounts; it makes no Supabase connection
and is never imported by the production entry point. It cannot start without
both explicit test-only environment settings. Stop it after browser checks.
Fixture accounts use viewer/member/admin at example.test and the password
browser-test-password; these are disposable test values, not real credentials.

The passing fixture tests are not proof of the real project's RLS or database
schema. A live staging test with assigned test accounts is still required.

References:
- [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser)
- [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase sign-in](https://supabase.com/docs/reference/javascript/auth-signinwithpassword)
