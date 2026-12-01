# Pre-live audit

Date: 2026-12-01 · Branch: `feature/full-app` · Nothing was run against the live
Supabase project. The reference schema is `database/tests/schema.sql` (a copy of
the live tables) plus every migration in `database/migrations/`.

Tests added for this audit:

- `database/tests/prelive.test.mjs` — schema contract checks
- `backend/src/prelive.test.ts` — origin, redirect and cookie checks

## Summary

| # | Area | Result | Fixed? | Test |
|---|---|---|---|---|
| A-1 | CORS / CSRF origin | **Bug**: a `CLIENT_ORIGIN` with a trailing slash (`https://app.example/`) rejected every write with 403 and CORS failed | Yes, `normalizeOrigin()` in `backend/src/app.ts` | `A-1: CLIENT_ORIGIN with a trailing slash…` |
| A-2 | Auth redirect URLs | **Bug**: if `CLIENT_ORIGIN` was unset, sign-up confirmation emails had no `redirect_to` and fell back to the Supabase *Site URL*, while password reset used the app's default origin. They now both come from the one normalized origin | Yes, `routes/account.ts` passes `origin + '/signin'` | `A-2: confirmation and reset emails link back…` and the gateway sign-up test (checks `redirect_to`) |
| A-3 | Cookie settings | OK: `HttpOnly; SameSite=Strict; Path=/api; Max-Age≤3600`, plus `Secure` when `NODE_ENV=production`. Localhost over http has no `Secure`, so the cookie still works. Works in production only if the app and API share one origin (see A-8) | n/a | `A-3`, `A-4` |
| A-4 | Tables, columns, FK embed names | OK: all 100+ select items in the backend (tables, columns and `!…_fkey` names) exist in the migrated schema and join the tables they claim to | n/a, guard test added | `every table, column and foreign-key name…` |
| A-5 | Enum values | OK: `Open`, `In Progress`, `Review`, `Complete`; `Photo`/`Video`; `Freehand`; and roles `Admin`, `Project Manager`, `Contractor`, `Pending`, `Denied` | n/a | `enum values the code writes…` |
| A-6 | Storage buckets and paths | OK: `drawings`, `media`, `documents` and `reports` all exist and are private. Object names start with `{project_id}/…`, which is what the policies read through `path_uuid(name, 1)` | n/a | `every Storage bucket…` plus the existing p4/p6/p7 Storage policy tests |
| A-7 | Migration safety | **Bug**: `20261027_scrum57_plan_member_removal.sql` had no preflight and failed if it was re-run ("policy already exists"). It may already be live, so it is now re-runnable and checks that SCRUM-14 is present. Every other migration refuses to run twice and leaves no changes behind | Yes | `SCRUM-57 can be re-run safely…`, `migrations that must not be re-run refuse cleanly…` |
| A-8 | Cross-site deployment | **Risk**: the cookie is `SameSite=Strict` and writes require `Origin == CLIENT_ORIGIN`, so a frontend and API on different sites cannot share the session | Yes (Task 5): one Render service serves both the SPA and `/api` | `serves the built frontend…` (backend) |
| A-9 | Server binding / proxy | **Deploy bugs**: `index.ts` listens on `127.0.0.1` by default, which is unreachable on Render. `trust proxy` is off by default, so behind Render's proxy every client shares one IP for rate limiting, and five sign-ups in 15 minutes would lock out everyone | Yes, via `render.yaml` (`HOST=0.0.0.0`, `TRUST_PROXY=true`) | n/a (configuration) |
| A-10 | Build on a host | **Deploy bug**: `tsx` (backend runtime) and `vite` are devDependencies, so `NODE_ENV=production npm ci` would skip them | Yes, `render.yaml` uses `npm ci --include=dev` | CI workflow runs the same commands |
| A-11 | Sessions | **Limitation**: sessions are held in memory, so a restart or a free-tier spin-down signs everyone out, and sessions last at most one hour with no refresh. Acceptable for the class demo; documented in DEPLOY.md | No (by design) | existing `Sessions` tests |

## Details

### Schema and migration order (A-4 to A-7)

- The migrations' file-name dates sort them into dependency order, and each
  preflight checks for the previous step (`sitesync_authz` → `sitesync_provisioning`
  → `p2_users_update_self` → `sitesync_app` → …).
- **On the live database, SCRUM-14 is already applied.** Re-running it aborts at
  "sitesync_authz already exists" with no changes, which is safe. Start at
  SCRUM-57.
- Migrations that reuse live SDD tables (`security_audit`, `markups`, `media`,
  `ticket_activity`) use `CREATE TABLE IF NOT EXISTS` plus checks, and are tested
  against the live shapes in `schema.sql`. For example, the live `media` MIME
  check is replaced and the live size check is kept.
- The live `drawings` bucket was assumed public. Phase 4 forces it private with
  the drawing limits.
- Rollbacks: 7 of 9 migrations have rollbacks, and `npm run build` applies them
  newest first and reapplies them. SCRUM-57 has no rollback; it only adds two
  policies, which can be dropped by hand.

### Auth redirect URLs (A-2)

Both email links are built from the normalized `CLIENT_ORIGIN`:

| Email | Link target | Must be in Supabase → Auth → URL Configuration → Redirect URLs |
|---|---|---|
| Sign-up confirmation | `<CLIENT_ORIGIN>/signin` | yes |
| Password reset | `<CLIENT_ORIGIN>/reset-password` | yes |

Set the Supabase **Site URL** to `<CLIENT_ORIGIN>` as well.

### Cookies and CORS (A-1, A-3, A-8)

| Environment | Origin | Cookie | Works? |
|---|---|---|---|
| Local dev (`vite` proxy → :3001) | `http://127.0.0.1:5173` | no `Secure`, Strict, same origin through the proxy | yes |
| Production (single Render service) | `https://<service>.onrender.com` | `Secure`, Strict, same origin | yes |
| Frontend on Vercel calling the API directly on Render | two sites | Strict cookie not sent cross-site | **no**, so this setup is not used |
| Vercel rewrite `/api/*` → Render | one origin for the browser | works, but large uploads pass through Vercel's proxy limits | optional, see DEPLOY.md |

CORS only matters for the cross-site case. The API allows exactly
`CLIENT_ORIGIN` with credentials. Every cookie-authenticated write also checks
`Origin` on the server, which is the CSRF defence.
