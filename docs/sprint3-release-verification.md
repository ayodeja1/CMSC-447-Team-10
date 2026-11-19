# Sprint 3 acceptance and release checklist

**Project:** SiteSync · CMSC 447 Team 10  
**Scope:** Scrum Sprint 3, ending December 8, 2026  
**Status:** Test plan only. An unchecked box means **not yet verified**.

Use the [UI Design Document, Version 2](https://docs.google.com/document/d/1TeK9K91nqU7rSwMLKC_JIjAIYVfuONnL/edit) as the screen/validation specification. The documented S1–S5 screens are prototypes, and S6–S10 are **planned**; do not mark a planned feature complete just because a mockup exists.

## Core release path — verify first

| Jira | Scenario | Expected result | Verified |
| --- | --- | --- | --- |
| SCRUM-63/64 | Register a new user, confirm identity, and sign in | Account exists without a privileged role until a real Admin provisions it; no client-selected privilege escalation | [ ] |
| SCRUM-73/74/76 | Attempt unsupported, empty, >50 MiB, and mismatched drawing files | Clear error; existing drawing, selected page, tickets and markups remain intact; server independently rejects bad uploads | [ ] |
| SCRUM-72/75 | Upload and then reopen a supported drawing | Stored file is scoped to the project and can be accessed only by assigned users | [ ] |
| SCRUM-68/69 | Create a markup and ticket, reload the drawing | Persisted work appears on the same drawing revision and page | [ ] |
| SCRUM-70/71 | Repeat drawing save/reload after signing in on two devices | Behavior is documented: what is server persisted vs. local; no silent loss | [ ] |
| SCRUM-105/106 | Sign in as Admin, Project Manager, Contractor, and an unrelated user | Server enforces membership and per-role permissions; forbidden actions return 401/403/404 and write no data | [ ] |
| SCRUM-104 | Open deployed application (not localhost) | Frontend and backend respond, correct environment variables are configured, HTTPS works, and secrets are not browser-exposed | [ ] |

## Regression cases for non-admin permission denials (SCRUM-85)

- [ ] A Project Manager cannot list or delete Admin-only plan members.
- [ ] A Contractor cannot list or delete Admin-only plan members.
- [ ] A signed-in user without project membership cannot access the drawing's plan members.
- [ ] An expired or unauthenticated request cannot call privileged routes.
- [ ] Changing a display-only role selector never grants backend privileges.
- [ ] An Admin cannot remove their own membership; revoking another user's access takes effect for subsequent operations.
- [ ] Confirm denied requests cause no database changes; record redacted HTTP responses and test accounts in Jira.

*Automated mocked-API coverage exists in `backend/src/app.test.ts` and `frontend/src/planMembers.test.js`. Real Supabase RLS and deployed role checks are separate and still required by SCRUM-105/106.*

## Drawing-type validation cases (SCRUM-74/90)

- [ ] PDF (valid), PNG, JPEG, WebP, and GIF drawing opens locally.
- [ ] Empty drawing rejected and error displayed next to upload area.
- [ ] Unsupported `.svg`, `.txt`, or `.html` drawing rejected.
- [ ] Extension/MIME mismatches rejected.
- [ ] 50 MiB boundary accepted; 50 MiB + 1 byte rejected.
- [ ] Previously selected drawing and ticket/markup state remain intact on rejection.
- [ ] Server upload API independently checks actual file content, type and size; file name/MIME alone are untrusted.
- [ ] Confirm failed server upload leaves current drawing intact and does not create a phantom revision.

*Automated client validation tests are in `frontend/src/drawingUpload.test.js`. The server endpoint and server rejection tests are not yet present.*

## Demo readiness

- [ ] Start with a stable deployed URL or a tested local fallback.
- [ ] Sign in as a real project member and choose an authorized drawing.
- [ ] Display a drawing, place a pin/ticket and make a permitted update.
- [ ] Reload the same revision and show the state that truly persists.
- [ ] Demonstrate a denied action (Contractor vs. Admin).
- [ ] Have the SRS, SDD, UI document, testing report, sprint report and GitHub/Jira contribution links ready.
- [ ] Ensure the instructor and grader can access the team Google Drive documents.

## Recording evidence

For each checked item record: date/time, test environment, role/test fixture, Jira issue ID, expected outcome, observed outcome, screenshots/logs with credentials redacted, and a GitHub commit or PR link. Do not check tests solely because a corresponding Jira task exists.

**Open risk:** Only the reviewable code and mocked tests can be checked automatically in GitHub Actions. Deployment, Supabase storage/RLS, and two-device behavior require configured infrastructure and test accounts.
