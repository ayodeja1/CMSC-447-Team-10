# Sprint 2 live permission verification

## Isolated fixture

The user-created, confirmed Auth identity is linked to an active Contractor
profile. No credential is committed or copied into this checklist. The trusted
owner seeded the fixture on behalf of this test identity; this does not imply
Contractors can create tickets through the application.

- Project: SCRUM-14/53 isolated permission test (f5300000-0000-4000-8000-000000000101).
- Revision: f5300000-0000-4000-8000-000000000301, one page, application/pdf.
- File: backend/test/fixtures/sprint2-permission-test.pdf, 2101 bytes.
- Storage key: local-review://sprint2-permission-test.pdf. This is explicitly
  local test metadata; no Supabase Storage object has been uploaded.
- Assigned fixture ticket: f5300000-0000-4000-8000-000000000401.
- Unassigned control ticket: f5300000-0000-4000-8000-000000000402.

The live role-impersonation query confirms Contractor, one project membership,
one revision, one visible ticket, and zero visible unassigned tickets.

## Real session procedure

The PDF is open in the local viewer and the confirmed email is prefilled. The
user must enter their private password and sign in directly. A controlled
loopback backend process temporarily overrides the account gate for testing;
the saved ignored backend environment keeps the gate false until verification.

1. Confirm session revision/role reads succeed through real Auth and PostgREST.
2. Select the test revision. Confirm assigned-only ticket visibility and readable
   author labels; confirm ticket position survives zoom and page/context changes.
3. Change assigned progress, add a labelled test comment, reload and confirm
   persistence. Refuse creation, details edits, completion and unassigned access.
4. Only after specific confirmation, temporarily test the same identity as
   Project Manager and Admin inside its sole test project. Verify create/edit,
   completion/reopen and current-role revocation without relying on JWT metadata.
5. Restore Contractor after any elevated test, including failures; sign out and
   verify session denial. Keep main unmerged and record exact results/limits.

The approved elevation sequence has completed and the account was restored.

## Completed real Contractor session checks

The user authorized temporary higher-role tests and supplied the existing test
password for sign-in. No credential was written into source, documentation,
configuration or logs. Real browser sign-in succeeded and listed the single
authorized revision as Contractor.

The viewer loaded only the assigned ticket, saved In Progress and a labelled
test comment, then reloaded the saved status and author/comment joins. The
authenticated API harness then kept one real JWT while the trusted owner
temporarily changed the database role. It passed 14 Project Manager checks,
10 Admin checks, nine restored-Contractor checks and 17 Contractor workflow
checks (50 HTTP checks total). These cover current-role refresh instead of JWT
metadata, project-scoped creation, forged-field rejection, immutable placement
and assignment, details edits, completion/reopen, comments, assigned-only
visibility, revoked elevated actions after restoration, and successful assigned
progress/comments.

The browser reloaded both persisted comments and the status. Browser sign-out
cleared the tickets and returned the sign-in form. The independent API test
session was signed out too. The dashboard and final API phase both confirmed
Contractor and sole-test-project access after the temporary Manager/Admin grants
were removed.

## Remaining limitation

Foreign-ID denials passed, but the proposed unshared control project's existence
was not owner-verified, so they do not prove isolation from an existing second
project. Real JWT checks after membership removal and while the project is
archived were not run; their local and rollback-only database coverage still
passes. Keep main unmerged and the saved account gate false until the team either
runs those owner-only phases or explicitly accepts them as follow-up release work.
