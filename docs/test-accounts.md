# SiteSync test accounts and manual checklist

Use four accounts you control: Admin, Project Manager, Contractor and Pending.
Never commit their passwords; keep them in your password manager. Setup steps
(migrations, environment, seed) are in `docs/SETUP.md`.

## Create the accounts

- **In the app:** open `/signup`, fill in Email, Display name, Password and
  Confirm password. If email confirmation is on, open the link (it returns to
  `/signin`). New accounts land on the **Pending** page.
- **In the Dashboard:** Authentication → Users → Add user → Create new user,
  tick **Auto Confirm User**.

Either way the sign-up trigger creates a **Pending** profile. Then run
`database/seed/test-project.sql` with the four emails. It approves the Admin,
Project Manager and Contractor, creates **Harbor House** (A-101, A-201, S-101),
six tickets in all four statuses (one overdue), comments, markups and
notifications. Finally upload the seed drawings (`npm --prefix backend run seed:drawings`).

## What each role can and cannot do

| Role | Can | Cannot |
|---|---|---|
| **Admin** | Everything a Project Manager can on projects they belong to; approve/deny users and change roles; deactivate users; create, archive and restore projects; add/remove members; read the audit log | Change own role, deactivate or remove themselves; see project content without membership |
| **Project Manager** | Add sheets and upload revisions; place, edit, assign, complete and reopen tickets; set due dates; All tickets with filters; export reports; upload/delete documents; mark up | Admin page; projects they are not a member of |
| **Contractor** | My Tasks; assigned tickets only; move them Open ↔ In Progress ↔ Review; comment; add photos/videos; mark up; download documents | Create, edit, assign, complete or reopen tickets; All tickets; reports; upload documents; Admin |
| **Pending / Denied** | Sign in and see the Pending page (it redirects when approved) | Every other page and API |

## Manual test checklist

> The full numbered script with expected results, pass/fail boxes, the
> two-device test and the class demo is `docs/E2E-TEST-SCRIPT.md`. The list
> below is the short version.

Sign out between roles. "Harbor House" is the seeded project.

### Pending
- [ ] Signing in goes to **/pending** ("Waiting for approval"); typing `/projects` in the address bar redirects back to /pending.
- [ ] As Admin (another browser), approve the account as Contractor. Within ~15 s the Pending page opens My Tasks, and Notifications shows "account approved".
- [ ] Set the role to **Denied**: the Pending page shows "Access denied".

### Sign-up, password reset, settings (any account)
- [ ] `/signup` shows errors under the field: invalid email, 81-character name, 7-character password, mismatched confirmation; a used email shows "An account with this email already exists."
- [ ] `/forgot-password` always says "Check your email"; the email link opens `/reset-password`, the new password works, and the token disappears from the address bar.
- [ ] Settings: rename yourself (the sidebar updates), change password, toggle theme, sign out.

### Contractor
- [ ] Lands on **My Tasks**: assigned tickets sorted by due date; "Replace cracked tile" shows **Overdue**; the Complete ticket is hidden until the status filter is "All".
- [ ] Sidebar has no Tickets or Admin link; `/projects/<id>/tickets` and `/admin` show the 403 page.
- [ ] Open a task: change status to In Progress, then Review (Complete is not offered); history lists each change with your name.
- [ ] Post a comment (an empty comment shows "Enter a comment before posting.").
- [ ] Media gallery: add a JPEG (thumbnail appears) and an MP4; a 12 MB photo or a .gif is refused with the DV-18/DV-19 message; select a thumbnail for the full-size view.
- [ ] Sheets → A-101: only your assigned pins show; draw a markup on layer "Field notes", hide/show the layer, undo and redo; Place ticket is disabled.
- [ ] Documents: list and download; no Upload or Delete buttons.

### Project Manager
- [ ] Sheets page groups Architectural (A-101, A-201) and Structural (S-101); A-201 says "No drawing uploaded yet".
- [ ] Upload a drawing to A-201 (PDF ≤ 50 MB). A .gif or 60 MB file is refused and nothing changes. Upload a second revision to A-101; the revision selector shows Rev 2 (latest), and Rev 1 opens read-only.
- [ ] Add a sheet (title, number, discipline, file); a duplicate sheet number is refused.
- [ ] Workspace: Place ticket with assignee and due date; an empty title shows "Enter a ticket title."; pins stay put while zooming.
- [ ] All tickets: filter by status, contractor (including Unassigned), sheet and Overdue only; change a status and an assignee inline.
- [ ] Ticket page: Edit ticket, reassign, change the due date, mark Complete, then reopen.
- [ ] Export report: preview updates with the filters; Export PDF downloads a report; a filter with no matches produces a PDF saying "No tickets match the selected filters".
- [ ] Documents: upload a PDF and a .docx, download, delete (with confirmation).
- [ ] No Admin link; `/admin` shows 403.

### Admin
- [ ] Admin → Pending approvals: approve with a role; deny with confirmation.
- [ ] Users: change another user's role; your own role selector is disabled; deactivate and reactivate a user (the user is locked out meanwhile).
- [ ] Projects and members: create a project (an empty or 121-character name shows the DV-21 message); it appears in the project switcher; add and remove a member (you cannot remove yourself); archive the project, then confirm that sheets, tickets and documents become read-only; restore it.
- [ ] Audit log lists each change above with your name.
- [ ] Everything in the Project Manager list works on Harbor House.

### Everyone
- [ ] The light/dark toggle works on every page, including sign-in.
- [ ] Keyboard only: Tab reaches the skip link, sidebar, controls and dialogs; Esc closes dialogs.
- [ ] Stop the backend: pages show an error with **Try again**, never a blank screen.
- [ ] After **Sign out**, the back button does not show account data.
