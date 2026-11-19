# Frontend

Client-side application for the initial drawing viewer.

## Status

**Initial stack: React + Vite.**

The first implementation is a browser-based drawing viewer. The team can
revisit this initial stack choice as the project architecture takes shape.

## Planned scope

The punch list application frontend is expected to include:

- Top navigation and project selector
- Sidebar navigation
- Sheets, Tasks, RFIs, Field Reports, Documents, Photos, Submittals
- Team and Settings
- PDF / document viewing area with sheet and revision information
- Download, Export, and Filter controls
- Sheet Info panel
- PDF zoom controls and markup toolbar

These are planned features, not implemented ones.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Use **Upload drawing** to preview a PDF or
image from your computer. The current viewer runs entirely in the browser;
uploads are local previews and are not sent to a server or saved after reload.

## Current viewer scope

- Render PDF pages and common browser-supported images, fitted to the viewing area
- Move through pages in a PDF; reset navigation when changing files
- Zoom in/out and drag to pan the drawing
- Download the selected local file
- Show errors for unsupported or unreadable files
- Keep the viewer accessible in narrow browser windows

Server upload and revision history are not implemented. Freehand markups are
saved in browser storage for the selected local drawing and restored when that
drawing is opened again. Downloading still returns the original file.

Admins connected to an account drawing can list its project members and remove
another member after confirmation. The server and database policy enforce the
admin-only rule and prevent self-removal.

## SCRUM-20 manual verification

1. Start the app and confirm the labeled sample drawing is visible.
2. Choose a multipage PDF. Confirm the full first page fits, then navigate to
   another page using the arrows and page number field.
3. Choose a PNG or JPEG. Confirm it renders and the page count resets to 1.
4. Choose a portrait drawing and resize the window. Confirm the full drawing
   still fits at 100% zoom.
5. Choose an unreadable PDF or image. Confirm an error appears, then select a
   valid drawing to recover. Selecting the same file again should also work.
6. Confirm zoom, pan, fit, and download still work with a selected drawing.

SCRUM-20 introduced local rendering. SCRUM-51 adds the temporary markup
controls described below. Ticket interactions, server storage, and revision
history remain separate work.

## SCRUM-51 toolbar

- Select **Pan drawing** or **Freehand markup** to choose how dragging behaves.
- Markups use drawing-relative coordinates and stay aligned during zoom,
  panning and resizing. Each PDF page has its own history.
- Undo, redo, and clear apply to the current page. Clear can be undone.
- Focus the drawing viewer to use Ctrl/Cmd+Z for undo, Ctrl/Cmd+Shift+Z
  or Ctrl/Cmd+Y for redo.
- Selecting another file clears temporary markups and resets the active tool.
- Zoom stays between 50% and 300%; fit resets both zoom and panning.
- Markup is disabled while a selected drawing is loading or unreadable.

Run `npm test` for markup history and coordinate checks. In the browser, draw
on two PDF pages, undo and redo on each, clear and undo clear, then pan, zoom,
resize, and switch files. Confirm marks stay on their original page and reset
when selecting another file. Confirm Pan moves the sheet without adding marks.

Ticket placement and role permissions remain separate tasks.

## SCRUM-52 ticket placement

Select **Place ticket**, then click a location on the drawing. Enter a required
title and optional description, then choose **Create ticket**. A numbered pin
appears at that location. Click a pin to reopen its details. **Place at center**
provides a keyboard-accessible placement option. Cancel or Escape creates no pin.

Pins use drawing-relative coordinates and remain aligned during pan, zoom,
and resizing. PDF pages have separate pins; ticket numbers are unique within
the selected drawing. Switching files clears temporary tickets and markups.
Reloading also clears them. Downloads remain the original file.

Validation: `npm test` covers ticket creation, text validation, page isolation,
IDs, coordinate validation, and document resets, alongside toolbar history
checks. In the browser, create and reopen a ticket, cancel another, navigate
PDF pages, zoom/pan, and switch files. Confirm existing markup still works.
Persistence and role-based ticket interactions are not implemented here.

## SCRUM-53 local role interaction preview

The Jira title does not define a role matrix. This implementation uses a
**provisional** Viewer / Member / Admin policy for review:

- Viewer: open pins and read details, status and comments.
- Member: also create tickets, comment, and change progress between Open,
  In progress and Ready for review.
- Admin: also edit title/description and close or reopen tickets.
- Members cannot change the status of closed tickets. Comments remain available
  to members and admins on closed tickets for follow-up discussion.

Use **Preview ticket role** above the viewer to exercise each role. Switching
roles preserves tickets, but discards unsaved comment/edit drafts and exits ticket
placement. Switching files or reloading clears the local tickets and comments.
Editing preserves a pin's location, page and ID; cancelling an edit changes nothing.

This selector simulates roles. It does not authenticate a user, grant real
account privileges, or enforce access against a malicious browser client.
The mutation reducer checks the supplied preview role as well as the visible UI.
A future API must authenticate the user and enforce the team-approved policy
independently. Backend account authorization belongs to the separate account and
permission work; no server or authentication framework is introduced here.
The proposed role matrix still needs team confirmation before production use.

Validation: all 16 tests cover role-denied mutations, unknown roles, admin-only
editing/closure, closed-ticket restrictions, input limits, comments, target
isolation, resets and existing placement/markup behavior. Browser checks cover
member comments/progress, viewer read-only controls, admin edit/close/reopen,
member restrictions on closed tickets and cancelled edits.


## Account-connected ticket integration (SCRUM-53)

Choose **Account tickets** to sign in with an application Auth account, upload
the matching local PDF/image and choose one of the drawings assigned to that
account. A Supabase Dashboard collaborator invitation does not create or grant
an application user role automatically.

In Account tickets mode, roles come from the server; the preview role selector
is hidden. Creation, comments, edits and status changes are applied locally
only after a successful server response. Failed creates keep the form draft.
Expired/revoked access clears account data and disables ticket changes.
**Reload drawing tickets** refreshes data after a conflict. Switching files
clears the selected saved-drawing association; select the correct drawing again.
Drawing files and freehand markups are still local.

Local preview continues to work independently and never claims to save account
tickets. Switching to it is an explicit user action, never an error fallback.

Start the backend separately and use the exact configured origin. See
[backend setup](../backend/README.md) and
[database requirements](../database/scrum-53-contract.md). No live database
configuration or policies have been applied by this branch.

Validation now includes 23 frontend tests and 11 server tests, plus the
production browser fixture flow described in the review handoff. The normal
production-bundle size warning is nonblocking; the build succeeds.


Account mode now matches the observed SiteSync schema: Contractor, Project
Manager and Admin; project membership controls drawing access. Contractors
see only assigned tickets, can comment and move progress to Review. Managers
and Admins can create/edit and mark Complete or reopen. This operation policy
remains for team review. Unlike the local preview, database-backed ticket
details require a description (up to 4,000 characters) and a title up to 120.
The actual database uses Open, In Progress, Review and Complete status labels.


## SCRUM-56 save data from plans

Plan ticket data is validated and normalized prior to server transmission via
`formatTicketToSave`, enforcing drawing coordinate bounds (0–1), non-zero page
numbers, UUID revision scoping, title constraints (1–120 characters), and
description constraints (1–4,000 characters).

Saved ticket creation in account mode automatically applies `formatTicketToSave`
before calling the Supabase-backed API. The viewer header also adds a **Save plan data**
action that bundles active plan tickets (with comments and positions) and freehand
markups into a structured JSON snapshot (`exportPlanData`) for backup and offline
retention. All 26 unit tests pass, validating coordinate normalization, input
rejection, and plan data export formatting.


## SCRUM-57 allow admins to remove people from plans

- Implemented plan member management and removal permissions via `canManagePlanMembers`
  and `removeMemberFromPlan` in `planMembers.js`.
- Access rule: only users with the `admin` role are permitted to remove collaborators
  from the plan; non-admin roles (Contractor, Project Manager, Member, Viewer) are
  restricted.
- Added `PlanMembersDialog.jsx` presenting the plan's collaborator roster, role badges,
  and admin-only removal controls with inline confirmation dialogs.
- Integrated the Plan Members management modal directly into the drawing sheet header in
  `App.jsx`.
- All 31 unit tests pass (`src/planMembers.test.js` covers admin authorization, non-admin
  rejection, nonexistent user handling, and reducer state transitions).

## Drawing selection validation (Sprint 3)

Local preview accepts PDF, PNG, JPEG, WebP, and GIF drawings up to **50 MiB**.
Unsupported, empty, oversized, or mismatched-type selections show an inline
error near the drawing picker, without replacing the current drawing or losing
its markups and ticket context. Some operating systems do not report MIME types;
in that case the supported extension is used and the viewer still checks that
the file can open. This is **client-side selection validation only**; it does
not upload drawings to Supabase and must not substitute for server-side upload
validation when the upload endpoint is implemented.

Run `npm test` to check `src/drawingUpload.test.js` alongside the existing
frontend tests. A full browser regression is still recommended before merge.
