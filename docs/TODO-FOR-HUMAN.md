# Things that need a person (live credentials or dashboard access)

These could not be done from code. Everything else is in the repository.

1. **Apply the database migrations** listed in `docs/SETUP.md`, in order, in the
   Supabase SQL Editor as the project owner. Nothing was run against the live
   project.
2. **Supabase Auth → URL Configuration → Redirect URLs:** add
   `<CLIENT_ORIGIN>/signin` (sign-up confirmation) and
   `<CLIENT_ORIGIN>/reset-password` (password reset). Without them Supabase
   rejects the links.
3. **Supabase Auth → Email templates:** the default "Reset password" template
   works. If you customise it, keep `{{ .ConfirmationURL }}`.
4. **Optional:** if "Secure password change" is enabled, users must have signed
   in recently to change their password from Settings.
5. **Report retention (SDD: "kept 30 days").** Storage has no built-in expiry.
   Either add a scheduled job (Supabase cron / Edge Function) that deletes
   `reports/*` objects older than 30 days, or periodically clean the bucket from
   the dashboard.
6. **HEIC thumbnails** depend on the server's `sharp`/libvips build. If HEIC
   photos show placeholders instead of thumbnails, that build lacks HEIC
   decoding; the photos themselves are stored and downloadable.
