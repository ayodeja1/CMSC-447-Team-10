# Things that need a person

These steps need credentials, dashboard access or a decision. Everything else
is in the repository. Nothing has been run against the live Supabase project.

## 1. Push the branch and open the PR (the automatic push failed)

This working copy has **no `origin` remote**, so `git push -u origin
feature/full-app` failed with "Please make sure you have the correct access
rights and the repository exists". The GitHub CLI (`gh`) is not installed
either. Run these from the repository root:

```bash
git remote add origin https://github.com/ayodeja1/CMSC-447-Team-10.git   # the URL in the old README; change it if needed
git fetch origin
git push -u origin feature/full-app
```

This local `main` started from a snapshot of the code, not from the GitHub
history. If GitHub refuses the PR because the histories are unrelated, rebase
the branch onto the real `main` first:
`git rebase --onto origin/main main feature/full-app`. Resolve any conflicts,
then push with `git push -u --force-with-lease origin feature/full-app`.

Then open the PR, either on GitHub (**Compare & pull request**, base `main`;
paste `docs/PR-DESCRIPTION.md` as the description) or with the CLI:

```bash
winget install GitHub.cli     # once
gh auth login                 # once
gh pr create --base main --head feature/full-app \
  --title "SiteSync: full application, ready to go live" \
  --body-file docs/PR-DESCRIPTION.md
```

## 2. Database (Supabase SQL Editor, as owner)

Apply migrations **2–12** from `docs/DEPLOY.md` §3, in order. SCRUM-14 (#1) is
already live, and re-running it only stops with "already exists". Then set
`TICKET_AUTHORIZATION_READY=true`.

## 3. Supabase Auth settings

Authentication → URL Configuration:

- **Site URL** = the production URL.
- **Redirect URLs**: `<URL>/signin` and `<URL>/reset-password`, for production
  and for `http://127.0.0.1:5173`.
- Decide whether **Confirm email** stays on (both modes work).
- If you customise the email templates, keep `{{ .ConfirmationURL }}`.
- If "Secure password change" is on, users must have signed in recently before
  changing their password in Settings.

## 4. Deploy

Follow `docs/DEPLOY.md`: Render → New → Blueprint, then set `CLIENT_ORIGIN`,
`SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Render deploys `main`, so merge
the PR first, or change `branch:` in `render.yaml`.

## 5. Report retention secrets

Add the GitHub repository secrets `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
`CLEANUP_ADMIN_EMAIL` and `CLEANUP_ADMIN_PASSWORD` (an Admin account). Until
they exist, the daily **Report retention** workflow skips itself.

## 6. Check the documents against the SDD and SRS

The SDD, SRS and UI document are not in the repository, so the rule wording in
`docs/RLS-REVIEW.md` and the section mapping in `docs/SRS-SDD-UPDATES.md` come
from the IDs cited in the code. Check BR-02, BR-03, FR-04 and BR-07, and the
SCRUM-86 to 89 split in `docs/JIRA-EVIDENCE.md`, against the real documents and
Jira.

## 7. README details

Fill in the team table (Zakari's GitHub handle; areas per member) and replace
the screenshot placeholders with images in `docs/screenshots/`.

## 8. Optional

- **HEIC thumbnails** depend on the server's `sharp`/libvips build. Without HEIC
  support, the photos are still stored and downloadable but show a placeholder.
- Enable branch protection on `main` (require a PR and the CI check).
