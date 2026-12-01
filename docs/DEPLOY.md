# Deploying SiteSync (SCRUM-104)

SiteSync deploys as **one free Render web service**. It builds the React app
and serves it from the same Express server that answers `/api/*`, so the
browser sees a single origin, for example `https://sitesync.onrender.com`:

```
Browser ──https──▶ Render web service (Express)
                     ├─ /api/*      JSON API (session cookie, Origin check)
                     ├─ /health     health check
                     └─ everything else → frontend/dist (React SPA)
                                  │
                                  └──▶ Supabase (Auth, Postgres + RLS, Storage)
```

**Why not Vercel and Render on separate domains?** The session cookie is
`HttpOnly; Secure; SameSite=Strict`, and the API rejects writes whose `Origin`
is not `CLIENT_ORIGIN`, which is the CSRF defence. A frontend on `*.vercel.app`
calling an API on `*.onrender.com` is cross-site, so the browser would not send
the cookie. A Vercel rewrite (`frontend/vercel.json`) solves that, but every
upload would then pass through Vercel's proxy, with its own body-size and time
limits, while SiteSync accepts drawings up to 50 MB and videos up to 100 MB. The
single Render service has neither problem, has no CORS setup, and costs one
free service.

## 0. Before you start

- [ ] All database migrations are applied to the Supabase project (see
      `docs/SETUP.md` and §3). **SCRUM-14 is already live; start at SCRUM-57.**
- [ ] The repository is on GitHub, and `feature/full-app` is merged into `main`
      (Render deploys `main`; see `render.yaml`).
- [ ] You have the Supabase **Project URL** and **publishable key** (Supabase →
      Project Settings → API Keys). **Never** use the `service_role` or
      `sb_secret_…` key: the app refuses it.

## 1. Create the Render service

1. Go to <https://dashboard.render.com> and sign in with GitHub.
2. Click **New +** → **Blueprint**.
3. Choose the SiteSync repository and click **Connect**. Render reads
   `render.yaml` and shows one web service called **sitesync** on the **Free** plan.
4. Render asks for the three variables marked `sync: false`:

   | Key | Value |
   |---|---|
   | `CLIENT_ORIGIN` | `https://sitesync.onrender.com`. Use the exact URL Render shows for the service. If the name is taken, Render adds a suffix; use the real URL, and fix it after the first deploy if needed |
   | `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` (or the legacy `anon` JWT) |

5. Click **Apply**. The first build takes about 3–5 minutes.
6. When the service shows **Live**, open **Settings** and check the URL at the top
   of the page. If it differs from `CLIENT_ORIGIN`, go to **Environment**, fix
   `CLIENT_ORIGIN` (a trailing slash is fine) and click **Save, rebuild and deploy**.

The other variables come from `render.yaml` and need no changes:

| Key | Value | Why |
|---|---|---|
| `NODE_ENV` | `production` | `Secure` cookies |
| `HOST` | `0.0.0.0` | Render cannot reach the default `127.0.0.1` |
| `TRUST_PROXY` | `true` | Real client IPs for the sign-in and sign-up rate limits |
| `STATIC_DIR` | `../frontend/dist` | Serves the built SPA |
| `TICKET_AUTHORIZATION_READY` | `true` | Enables saved data. Set it to `false` if the migrations are not applied yet |
| `NODE_VERSION` | `22` | Same as CI |

## 2. Supabase settings for production

In the Supabase dashboard for the project:

1. **Authentication → URL Configuration**
   - **Site URL:** `https://sitesync.onrender.com` (your `CLIENT_ORIGIN`)
   - **Redirect URLs → Add URL**, once for each:
     - `https://sitesync.onrender.com/signin` (sign-up confirmation)
     - `https://sitesync.onrender.com/reset-password` (password reset)
     - Keep `http://127.0.0.1:5173/signin` and
       `http://127.0.0.1:5173/reset-password` for local development.
   - Click **Save**.
2. **Authentication → Sign In / Providers → Email:** decide whether **Confirm
   email** is on. Both modes work: with it off, new users land straight on the
   Pending page.
3. **Authentication → Emails:** the built-in mail service sends only a few
   emails per hour, which is enough for a class demo. For more, set up custom
   SMTP (optional).
4. **Storage:** after the migrations, the buckets `drawings`, `media`,
   `documents` and `reports` exist and are **private**. Do not make them public.

## 3. Database migrations (once, SQL Editor, as owner)

Open **SQL Editor → New query**, paste each file and click **Run**, in this order:

1. ~~`20261026_scrum14_ticket_permissions.sql`~~ (already applied to the live project)
2. `20261027_scrum57_plan_member_removal.sql` (safe even if it was already applied)
3. `20261120_scrum63_signup_profiles.sql`
4. `20261122_p2_profile_self_update.sql`
5. `20261123_p3_admin.sql`
6. `20261124_p4_sheets_storage.sql`
7. `20261125_p5_markups.sql`
8. `20261126_p6_tickets.sql`
9. `20261127_p7_documents_notifications.sql`
10. `20261128_p8_rls_review.sql`
11. `20261129_p9_ticket_description_optional.sql`
12. `20261130_p10_report_retention.sql`

Each file checks that the previous one ran. If one stops with an error,
nothing in that file was applied; read the message, fix the cause and run it
again. Then run `database/verify-deployed.sql` if you want to confirm the
deployed permissions.

## 4. Verify the deployment

- [ ] `https://<service>.onrender.com/health` returns
      `{"status":"ok","service":"sitesync-backend"}`.
- [ ] `https://<service>.onrender.com/projects` (a deep link) shows the sign-in
      page, not a 404.
- [ ] Sign in as the seeded Admin. In DevTools → Application → Cookies,
      `sitesync_session` is **HttpOnly**, **Secure**, **SameSite Strict**, with
      path `/api`.
- [ ] Sign up a new account. The confirmation email link opens `…/signin` on the
      Render URL, not localhost, and the account lands on **Pending**.
- [ ] Forgot password: the email link opens `…/reset-password` on the Render URL.
- [ ] Upload a drawing as a PM and open it in the workspace. The file loads
      through a signed Supabase URL.
- [ ] Run the role scripts in `docs/E2E-TEST-SCRIPT.md`.
- [ ] Optional: `npm --prefix backend run check:live-denials` against the
      production URL (see `backend/README.md`).

## 5. Report retention (30 days)

Add these **repository secrets** (GitHub → Settings → Secrets and variables →
Actions → New repository secret): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
`CLEANUP_ADMIN_EMAIL` and `CLEANUP_ADMIN_PASSWORD` (an Admin account, ideally a
dedicated one). The **Report retention** workflow then runs every day. To try
it, open **Actions → Report retention → Run workflow** with "dry run" ticked.
To run it by hand: `npm --prefix backend run cleanup:reports -- --dry-run`.

A pure `pg_cron` job is not used. Deleting `storage.objects` rows in SQL leaves
the files behind or is blocked, and calling the Storage API from the database
would need a service key, which this project does not store.

## 6. Known limits of the free tier

- **Spin-down:** the free service sleeps after about 15 minutes without
  traffic. The next request takes 30–60 s to wake it. Open the site a minute
  before a demo.
- **Sessions live in server memory.** A restart, deploy or spin-down signs
  everyone out, and a session lasts at most one hour. Users simply sign in
  again.
- **Memory (512 MB):** a 100 MB video is held in memory while it uploads, so
  avoid several large uploads at once.

## Alternative: Vercel frontend with a rewrite to Render

Use this only if you need the frontend on Vercel. On Vercel, set **Root
Directory** to `frontend` and edit `frontend/vercel.json`, replacing
`REPLACE-WITH-RENDER-SERVICE` with the Render host. On Render, set
`CLIENT_ORIGIN` to the Vercel URL and remove `STATIC_DIR`. The browser still
sees one origin, so cookies work, but large uploads may hit Vercel's proxy
limits. Test a 50 MB drawing and a 100 MB video before relying on it. Put the
Vercel URL in the Supabase Site URL and Redirect URLs instead.

## Continuous integration

`.github/workflows/ci.yml` runs `npm test` and `npm run build` for `database`,
`backend` and `frontend` on every push and pull request. It then builds the
exact Render bundle and boots it to check `/health` and the SPA shell.
