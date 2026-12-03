# Jira evidence: comments ready to paste

Each block below is a ready-to-paste comment. Test locations:

- backend: `backend/src/*.test.ts` (`npm test` in `backend/`)
- frontend: `frontend/src/*.test.js`
- database: `database/tests/*.test.mjs`

Results at the time of writing: database 74/74, backend 70/70, frontend 30/30,
all passing on `feature/full-app`.

> SCRUM-86 to SCRUM-89 are grouped as "media" in the task list, and their exact
> titles are not in the repository. The split below (86 photo upload, 87 video
> upload, 88 gallery and viewer, 89 media permissions and limits) is an
> assumption. Move the bullets if your tickets are split differently.

---

## SCRUM-66: Sign-up validation and duplicate email

**Done.** Invalid sign-up input is rejected in the browser and again on the
server with the UI-document messages. A duplicate email returns
"An account with this email already exists." (HTTP 409).

- Fixed a live-only case: when Supabase email confirmation is on, a repeat
  sign-up returns a stand-in user with no identities instead of an error. This
  is now also reported as a duplicate.
- Tests:
  - `backend/src/account.test.ts`: *sign-up validates input, normalizes fields and starts a Pending session when allowed* (includes the duplicate email → 409 and its message)
  - `backend/src/account.test.ts`: *sign-up refuses cross-origin, role-carrying and invalid requests* (bad email, long name, short password, extra fields such as `role`)
  - `backend/src/account.test.ts`: *sign-up attempts are throttled separately from sign-in*
  - `backend/src/gateway.test.ts`: *sign-up sends only the display name as metadata and reports email confirmation* (Supabase `user_already_exists` → 409)
  - `backend/src/closeout.test.ts`: *SCRUM-66: a repeat sign-up hidden by email confirmation (no identities) is reported as a duplicate email*
  - `frontend/src/accountSignUp.test.js`: *each invalid field reports the UI document message*, *valid sign-up details produce no errors, including limit edges*
  - `frontend/src/validation.test.js`: *email and display name follow DV-01/DV-14/DV-15*, *new passwords follow DV-16/DV-17*
  - `database/tests/signup.test.mjs`: *identities without email are skipped and existing profiles never block Auth sign-up*

## SCRUM-90: Server-side file size and type checks

**Done.** Drawings (PDF, PNG or JPEG, up to 50 MB), photos (JPEG, PNG or HEIC,
up to 10 MB), videos (MP4 or MOV, up to 100 MB) and documents (PDF, image,
DOCX, XLSX, CSV or TXT, up to 50 MB) are checked on the server in three ways:
the declared type, the file's own bytes (so a renamed file is rejected) and the
size. Bodies over the route limit get HTTP 413 before anything is stored. The
Storage buckets enforce the same limits.

- Tests:
  - `backend/src/closeout.test.ts`: *SCRUM-90: the server accepts files exactly at each limit and rejects one byte more, for every upload kind*
  - `backend/src/closeout.test.ts`: *SCRUM-90: unsupported types and renamed files are rejected for drawings, media and documents*
  - `backend/src/closeout.test.ts`: *SCRUM-90: request bodies over the route limit are refused before reaching storage (HTTP 413)*
  - `backend/src/sheets.test.ts`: *uploads reject wrong roles, spoofed or unsupported types, empty and oversized files*, *content sniffing recognises the supported formats*
  - `backend/src/tickets.test.ts`: *media: assigned contractors and managers upload photos (with thumbnails) and videos; others are denied* (GIF, spoofed JPEG and photos over 10 MB → 400)
  - `backend/src/documents.test.ts`: *managers upload, list and delete documents; members download; others are denied* (.exe and binary .txt → 400)
  - `database/tests/p4-sheets.test.mjs`: *the drawings bucket is private with the 50 MB limit and drawing types*
  - `frontend/src/validation.test.js`: *file checks follow DV-03/DV-18/DV-19 and reject wrong type or size*

## SCRUM-85: Admin-only endpoints

**Done.** Every `/api/admin/*` endpoint returns 403 to Project Managers,
Contractors, Pending and Denied users, and 401 when signed out. No write or
audit entry happens. The database enforces the same rules independently through
RLS and the Admin-only `admin_list_users()` function.

- Tests:
  - `backend/src/admin.test.ts`: *every admin endpoint denies Project Managers, Contractors, waiting and signed-out users* (loops over all Admin endpoints × PM, Contractor, Pending, Denied → 403 and signed out → 401, and checks zero writes and zero audit rows)
  - `backend/src/admin.test.ts`: *Admins approve and deny pending users and change roles, but never their own*
  - `database/tests/p3-admin.test.mjs`: *non-Admins cannot change roles, even their own through the self-rename policy*, *the Admin user directory includes emails for Admins only; anon cannot call it*, *Project Managers and Contractors cannot manage members or read the audit log*, *only Admins create, archive or restore projects*
  - `frontend/src/routing.test.js`: *wrong roles get a forbidden result; allowed roles render*, *Admin link shows only for Admins…*

## SCRUM-65: Email verification and password reset

**Done.**

- Sign-up sends a confirmation email that links to `<CLIENT_ORIGIN>/signin`.
  Signing in before confirming now says "Confirm your email address first…"
  instead of "Incorrect email or password."
- "Forgot password" always answers "Check your email" so it does not reveal
  which addresses have accounts. The link opens `/reset-password`, the token is
  removed from the address bar, and the new password is set through the API.
  Expired or invalid links explain what to do.
- Tests:
  - `backend/src/closeout.test.ts`: *SCRUM-65: signing in before confirming the email explains what to do instead of "incorrect password"*
  - `backend/src/prelive.test.ts`: *A-2: confirmation and reset emails link back to CLIENT_ORIGIN, even when CLIENT_ORIGIN is unset*
  - `backend/src/account.test.ts`: *sign-up validates input…* (`confirmationRequired: true`, and no session until the email is confirmed)
  - `backend/src/account.test.ts`: *forgot password never reveals whether an email exists and is same-origin only*, *password reset needs a well-formed recovery token and a valid password*, *password change needs a session, valid length and is rate limited*
  - `backend/src/gateway.test.ts`: *password reset requests hide unknown emails; setPassword maps Auth errors*
  - `frontend/src/recovery.test.js`: *recovery links yield the access token*, *expired, invalid or missing links explain what to do*
  - `frontend/src/accountSignUp.test.js`: *sign-up responses distinguish email confirmation from a signed-in wait*
- Manual check against the real email service: `docs/E2E-TEST-SCRIPT.md` §2.

## SCRUM-86: Upload ticket photos

**Done.** The assigned Contractor, or any Project Manager or Admin on the
project, uploads JPEG, PNG or HEIC photos (up to 10 MB) to a ticket. The server
creates a 320 px JPEG thumbnail. The file is stored before the row is written,
and a failed insert removes the stored files.

- Tests: `backend/src/tickets.test.ts` *media: assigned contractors and managers upload photos (with thumbnails)…*, *a failed media insert removes the stored file and thumbnail*; `database/tests/p6-tickets.test.mjs` *assigned contractors and managers attach media after storing the file; others cannot*

## SCRUM-87: Upload ticket videos

**Done.** MP4 and MOV files up to 100 MB. Files over 100 MB get HTTP 413 and
are never stored.

- Tests: `backend/src/tickets.test.ts` *media: … and videos; others are denied* (an MP4 upload by a manager → 201); `backend/src/closeout.test.ts` *SCRUM-90: request bodies over the route limit are refused…* (100 MB + 1 byte video → 413); `database/tests/prelive.test.mjs` *enum values the code writes match the database enums* (`Photo`, `Video`)

## SCRUM-88: Media gallery and viewer

**Done.** The ticket page lists a ticket's media with thumbnails. Selecting one
opens the full-size image or the video through a 15-minute signed URL. HEIC
files that the browser cannot show offer a download instead.

- Tests: `backend/src/tickets.test.ts` *media…* (list returns both items, signed URL for the full image, thumbnail URL); `backend/src/gatewayTickets.test.ts` *project tickets filter… people, activity and media map to API shapes*; `database/tests/prelive.test.mjs` *every table, column and foreign-key name…* (`media_uploaded_by_fkey` embed)

## SCRUM-89: Media permissions and limits

**Done.** Contractors see and add media only on tickets assigned to them.
Non-members and other Contractors get 404. Media is append-only: no role can
update or delete a media row. Limits are enforced in the browser, the API and
the bucket.

- Tests: `backend/src/tickets.test.ts` *media…* (another Contractor and an outsider → 404, GIF or spoofed file → 400, over 10 MB → 400); `database/tests/rls-matrix.test.mjs` *RLS SELECT matrix: contractor/outsider* (sees 1 of 2 media rows and objects, or none); `database/tests/p6-tickets.test.mjs` *assigned contractors and managers attach media…*; `backend/src/closeout.test.ts` SCRUM-90 tests; `frontend/src/validation.test.js` *file checks follow DV-03/DV-18/DV-19…*
