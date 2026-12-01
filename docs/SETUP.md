# SiteSync setup

How to run SiteSync locally against a Supabase project: environment,
database migrations (in order), seed data, and starting the app. No step needs a
service-role or secret key.

## 1. Prerequisites

- Node.js 20 or newer (tested with Node 25) and npm.
- A Supabase project with Auth, the Postgres database and Storage enabled.
- The project's **URL** and **publishable (anon) key** from
  Supabase Dashboard → Project Settings → API. Never use the `service_role`
  or `sb_secret_…` key; the backend refuses it.

## 2. Install

```bash
npm --prefix database ci
npm --prefix backend ci
npm --prefix frontend ci
```

## 3. Environment

Copy `backend/.env.example` to `backend/.env` (git-ignored) and fill in:

| Variable | Value |
|---|---|
| `SUPABASE_URL` | Your project URL, e.g. `https://abcd1234.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable/anon key only |
| `CLIENT_ORIGIN` | `http://127.0.0.1:5173` for `npm run dev` (use the exact host you open) |
| `TICKET_AUTHORIZATION_READY` | `true` once the migrations below are applied |
| `HOST`, `PORT` | Defaults `127.0.0.1` and `3001` (Vite proxies `/api` there) |
| `NODE_ENV` | `production` only behind HTTPS (turns on `Secure` cookies) |
| `TRUST_PROXY` | `true` only when running behind a reverse proxy |

The frontend needs no environment file in development; Vite proxies `/api` to
the backend.

## 4. Supabase Auth settings (Dashboard)

Authentication → URL Configuration → **Redirect URLs**: add
`<CLIENT_ORIGIN>/signin` (sign-up confirmation) and
`<CLIENT_ORIGIN>/reset-password` (password reset).

## 5. Database migrations — run in this order

Open each file in the Supabase **SQL Editor**, paste the whole file and run it as
the project owner (`postgres`). Each one is a single transaction with preflight
checks; if a check fails nothing changes. Skip any that are already applied
(SCRUM-14 was applied to the shared project on 2026-10-27).

| # | File | Adds |
|---|---|---|
| 1 | `database/migrations/20261026_scrum14_ticket_permissions.sql` | Base RLS for projects, drawings, tickets, comments |
| 2 | `database/migrations/20261027_scrum57_plan_member_removal.sql` | Admin member removal (safe to re-run until #10 is applied) |
| 3 | `database/migrations/20261120_scrum63_signup_profiles.sql` | Sign-up trigger, Pending/Denied roles |
| 4 | `database/migrations/20261122_p2_profile_self_update.sql` | Users rename themselves |
| 5 | `database/migrations/20261123_p3_admin.sql` | Admin: roles, projects, members, `security_audit` |
| 6 | `database/migrations/20261124_p4_sheets_storage.sql` | Sheet discipline/number, revisions, `drawings` bucket |
| 7 | `database/migrations/20261125_p5_markups.sql` | `markups` table |
| 8 | `database/migrations/20261126_p6_tickets.sql` | Assignment/due dates, `ticket_activity`, `media` + bucket |
| 9 | `database/migrations/20261127_p7_documents_notifications.sql` | `documents`, `notifications`, `documents`/`reports` buckets |
| 10 | `database/migrations/20261128_p8_rls_review.sql` | SCRUM-105 RLS fixes (membership reads, document file deletion) |
| 11 | `database/migrations/20261129_p9_ticket_description_optional.sql` | Ticket description optional (DV-08) |
| 12 | `database/migrations/20261130_p10_report_retention.sql` | Admin-only `expired_reports()` + expired-report deletion (30-day retention) |

Every migration from #4 on has a matching `.rollback.sql` file. Roll back in
reverse order. Rollbacks keep stored files and do not delete projects, tickets
or users; they do drop the tables that migration created (export first if the
data matters).

To check the migrations locally without touching Supabase:

```bash
npm --prefix database test     # RLS and trigger tests on a local PGlite database
npm --prefix database run build  # applies all migrations, rolls back, reapplies
```

## 6. Accounts and seed data

1. Create four accounts (Admin, Project Manager, Contractor, Pending) through
   the app's **Create account** page or Supabase Dashboard → Authentication →
   Add user (tick *Auto Confirm User*). See `docs/test-accounts.md`.
2. Open `database/seed/test-project.sql`, replace the four `REPLACE-ME` emails
   in section 1, and run the whole file in the SQL Editor. It is safe to re-run.
3. Upload the seed drawings (SQL cannot create files). Either:
   - `SEED_EMAIL=<admin email> SEED_PASSWORD=<password> npm --prefix backend run seed:drawings`
     (uses the publishable key and the Admin's own permissions), or
   - Dashboard → Storage → `drawings`, and upload
     `backend/test/fixtures/sprint2-permission-test.pdf` to the two paths listed
     under "upload this file" in the seed's result grid.

## 7. Run

```bash
npm --prefix backend run dev    # http://127.0.0.1:3001
npm --prefix frontend run dev   # http://127.0.0.1:5173
```

Open `http://127.0.0.1:5173`, sign in, and follow `docs/test-accounts.md` for
the per-role checklist.

For a production-style check: `npm --prefix frontend run build` then
`npm --prefix frontend run preview` (set `CLIENT_ORIGIN=http://127.0.0.1:4173`).
Any static host must serve `index.html` for unknown paths (SPA routing).

## 8. Tests and builds

```bash
npm --prefix database test && npm --prefix database run build
npm --prefix backend test && npm --prefix backend run build
npm --prefix frontend test && npm --prefix frontend run build
```

All tests use local fakes (in-memory gateway, mock Supabase server, PGlite);
none need credentials or network access.
