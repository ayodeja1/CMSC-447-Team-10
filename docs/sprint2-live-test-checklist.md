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

## Remaining real session checks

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

No elevation has occurred and no real sign-in workflow is yet marked passed.
There is no evidence of a production defect in the checks completed so far.
