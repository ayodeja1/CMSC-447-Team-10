# SiteSync end-to-end test script (SCRUM-106, SCRUM-71)

Run this against the deployed app, or locally after `docs/SETUP.md`, with the
seeded **Harbor House** project (`database/seed/test-project.sql` plus
`npm --prefix backend run seed:drawings`). Re-run the seed before each full
pass so the data starts in a known state.

**Accounts.** You need four accounts that you control: **Admin**, **PM**,
**Contractor** and **Pending** (see `docs/test-accounts.md`), plus a fresh email
address for the sign-up test. Keep passwords in a password manager, not in this
file.

**Recording results.** Tick ☐ → ☑ for a pass. For a failure, write the step
number, what you saw and a screenshot name in the *Notes* line under the section.

| Run info | |
|---|---|
| Tester | |
| Date | |
| URL | |
| Browser / device | |
| Seed re-run before the pass? | ☐ yes |

Seeded tickets (sheet A-101 unless noted):

| Ticket | Status | Assignee | Due |
|---|---|---|---|
| Patch drywall at corridor | Open | Contractor | in 7 days |
| Replace cracked tile, Unit 2 bath | In Progress | Contractor | 3 days ago (**overdue**) |
| Seal window frame, north wall | Review | Contractor | in 2 days |
| Adjust door closer, Room 104 | Complete | Contractor | 10 days ago |
| Touch up paint, stair landing | Open | — | — |
| Grout void at footing F-2 (S-101) | Open | Contractor | in 14 days |

---

## 1. Signed out

| # | Step | Expected result | Pass |
|---|---|---|---|
| 1.1 | Open `/projects` in a private window | Redirected to **/signin** | ☐ |
| 1.2 | Open `/this-does-not-exist` | The **404** page with a link home | ☐ |
| 1.3 | Sign in with a correct email and a wrong password | "Incorrect email or password." No account details are shown | ☐ |
| 1.4 | Open `<URL>/health` | `{"status":"ok","service":"sitesync-backend"}` | ☐ |
| 1.5 | Toggle light/dark on the sign-in page | The theme switches and is kept after reloading | ☐ |

Notes:

## 2. Sign-up, email verification and password reset (SCRUM-65, SCRUM-66)

| # | Step | Expected result | Pass |
|---|---|---|---|
| 2.1 | `/signup`: enter `not-an-email`, an 81-character name, a 7-character password and a different confirmation, then submit | Each field shows its own message under the field; nothing is created | ☐ |
| 2.2 | Sign up with the **Admin's** email | "An account with this email already exists." | ☐ |
| 2.3 | Sign up with a fresh email and valid details | If email confirmation is **on**: "Check your email". If it is **off**: you land on **/pending** | ☐ |
| 2.4 | (Confirmation on) Sign in **before** opening the email | "Confirm your email address first…", not "incorrect password" | ☐ |
| 2.5 | (Confirmation on) Open the confirmation link | It opens **`<URL>/signin`** (not localhost); signing in leads to **/pending** "Waiting for approval" | ☐ |
| 2.6 | Signed in as that Pending user, type `/projects` into the address bar | Back on **/pending** | ☐ |
| 2.7 | Sign out. `/forgot-password` with the fresh email, then with `nobody@example.com` | Both say "Check your email" | ☐ |
| 2.8 | Open the reset email link | It opens **`<URL>/reset-password`**, and the token disappears from the address bar | ☐ |
| 2.9 | Set a new password and sign in with it | Sign-in works; the old password no longer works | ☐ |
| 2.10 | Open the same reset link again | "This link … has expired" with a link to request a new one | ☐ |

Notes:

## 3. Pending account

| # | Step | Expected result | Pass |
|---|---|---|---|
| 3.1 | Sign in as **Pending** | **/pending** "Waiting for approval"; the sidebar has no project links | ☐ |
| 3.2 | Open `/admin`, `/my-tasks` and `/projects/<id>/tickets` | Each one sends you back to **/pending** | ☐ |
| 3.3 | Keep the page open. In another browser, the Admin approves the account as **Contractor** (§6.1) | Within about 15 s the page moves to **My Tasks**, and Notifications shows "Your account was approved as Contractor" | ☐ |
| 3.4 | Admin sets the role to **Denied**; the user reloads | "Access denied" on /pending | ☐ |
| 3.5 | Admin sets the role back to **Pending** for the next run | /pending shows "Waiting for approval" | ☐ |

Notes:

## 4. Contractor

| # | Step | Expected result | Pass |
|---|---|---|---|
| 4.1 | Sign in as **Contractor** | Lands on **My Tasks**; the sidebar has My Tasks and no Tickets or Admin link | ☐ |
| 4.2 | Look at the My Tasks list | Sorted by due date; "Replace cracked tile" shows **Overdue**; "Adjust door closer" is hidden until the status filter is **All** | ☐ |
| 4.3 | Open `/admin` and `/projects/<harbor-id>/tickets` | The **403** page both times | ☐ |
| 4.4 | Open "Patch drywall at corridor" and change the status to **In Progress**, then **Review** | Each change saves; **Complete** is never offered; History lists both changes with your name | ☐ |
| 4.5 | Post an empty comment, then "On site tomorrow" | The empty one shows "Enter a comment before posting."; the real one appears with your name | ☐ |
| 4.6 | Media: add a JPEG under 10 MB | A thumbnail appears; selecting it opens the full image | ☐ |
| 4.7 | Media: add an MP4 under 100 MB | It appears and plays | ☐ |
| 4.8 | Media: add a 12 MB photo, a `.gif`, and a `.txt` renamed to `.jpg` | Each one is refused with the DV-18/DV-19 message; nothing is added | ☐ |
| 4.9 | Sheets → **A-101** | Only your assigned pins show (not "Touch up paint"); **Place ticket** is disabled | ☐ |
| 4.10 | Draw a freehand markup on a new layer "Field notes", hide and show the layer, then undo and redo | The stroke follows each action; after a reload, the redone stroke is still there | ☐ |
| 4.11 | Documents | You can list and download; there is no Upload or Delete button | ☐ |
| 4.12 | Settings: change the display name | The sidebar user card updates at once | ☐ |

Notes:

## 5. Project Manager

| # | Step | Expected result | Pass |
|---|---|---|---|
| 5.1 | Sign in as **PM** | Lands on **Projects**; Harbor House is listed; there is no Admin link | ☐ |
| 5.2 | Open Harbor House → Sheets | Grouped **Architectural** (A-101, A-201) and **Structural** (S-101); A-201 says "No drawing uploaded yet" | ☐ |
| 5.3 | Upload a PDF to **A-201** | It uploads; the workspace opens Rev 1 | ☐ |
| 5.4 | Try a `.gif`, then a PDF over 50 MB | Both are refused with a clear message; the drawing does not change | ☐ |
| 5.5 | Upload a second revision to A-101 | The revision selector shows **Rev 2 (latest)**; Rev 1 opens read-only | ☐ |
| 5.6 | Add a sheet with a number that already exists (e.g. A-101) | Refused: the number is already used | ☐ |
| 5.7 | Workspace → **Place ticket** with an empty title | "Enter a ticket title." | ☐ |
| 5.8 | Place a ticket with a title, **no description**, assignee **Contractor** and a due date | Saves (the description is optional, DV-08); the ticket page shows "No description."; the pin stays in place while zooming | ☐ |
| 5.9 | **All tickets**: filter by status, by contractor (try **Unassigned**), by sheet, and **Overdue only** | The list matches each filter; the URL keeps the filters after a reload | ☐ |
| 5.10 | Change a status and an assignee inline from the list | Both save; the Contractor gets a notification | ☐ |
| 5.11 | Open a ticket → mark it **Complete**, then reopen it | Both changes appear in the History | ☐ |
| 5.12 | **Export report** with the filter "Open" | The preview matches; **Export PDF** downloads a PDF with a header, summary and one block per ticket | ☐ |
| 5.13 | Export with a filter that matches nothing | The PDF says "No tickets match the selected filters" | ☐ |
| 5.14 | Documents: upload a PDF and a `.docx`, download one, delete one (and confirm) | All work; the deleted file disappears | ☐ |
| 5.15 | Open `/admin` | **403** | ☐ |

Notes:

## 6. Admin

| # | Step | Expected result | Pass |
|---|---|---|---|
| 6.1 | Admin → **Pending approvals**: approve the Pending account as Contractor | It disappears from the list; the user sees §3.3 | ☐ |
| 6.2 | Deny a pending account (confirm) | Role **Denied**; the user sees "Access denied" | ☐ |
| 6.3 | Users: change another user's role | It saves; the audit log shows "ROLE_ASSIGNED Pending -> Contractor" (or similar) | ☐ |
| 6.4 | Try your own row | Your own role selector and Deactivate button are disabled | ☐ |
| 6.5 | Deactivate the Contractor; the Contractor reloads | The Contractor lands on /pending (inactive). Reactivate them, and access returns | ☐ |
| 6.6 | Create a project with an empty name, then a 121-character name | The DV-21 message each time | ☐ |
| 6.7 | Create "Demo Project" with PM as manager and a time zone | It appears in the project switcher; you and the PM are members | ☐ |
| 6.8 | Add the Contractor to Demo Project, then remove them | Both work; you cannot remove yourself | ☐ |
| 6.9 | Archive Demo Project, open it | Sheets, tickets and documents are read-only; uploads and new tickets are refused | ☐ |
| 6.10 | Restore Demo Project | Editing works again | ☐ |
| 6.11 | Audit log | Every action from 6.1–6.10 is listed with your name | ☐ |
| 6.12 | Repeat 5.2–5.14 on Harbor House | Same results as for the PM | ☐ |

Notes:

## 7. Everyone

| # | Step | Expected result | Pass |
|---|---|---|---|
| 7.1 | Keyboard only: Tab from the top of any page | The skip link comes first, then the sidebar and the controls; Esc closes dialogs; focus is always visible | ☐ |
| 7.2 | Stop the backend (local run) or open DevTools → Network → Offline | Pages show an error with **Try again**, never a blank screen | ☐ |
| 7.3 | Sign out, then press Back | No account data appears; you are sent to /signin | ☐ |
| 7.4 | DevTools → Application → Cookies | `sitesync_session` is HttpOnly, SameSite Strict, path `/api`, and Secure on https | ☐ |

Notes:

## 8. Two-device save and reload (SCRUM-71)

Use two different devices or browsers: **A** (laptop, PM) and **B** (phone or a
second browser, Contractor). Data must persist on the server, not in either
browser.

| # | Step | Expected result | Pass |
|---|---|---|---|
| 8.1 | A: as PM, place the ticket "Two-device test" on A-101, assigned to Contractor | Saved | ☐ |
| 8.2 | B: as Contractor, open My Tasks and reload | "Two-device test" is listed with its due date | ☐ |
| 8.3 | B: set the status to **In Progress** and comment "seen on device B" | Saved | ☐ |
| 8.4 | A: reload the ticket page | Status **In Progress**, the comment from B, and a History entry by the Contractor | ☐ |
| 8.5 | A: draw a markup on A-101 page 1 on layer "Device A" | Saved | ☐ |
| 8.6 | B: open A-101 and reload | The "Device A" markup is in the same place on the drawing, even at a different zoom or screen size | ☐ |
| 8.7 | B: add a photo to "Two-device test" | Saved, with a thumbnail | ☐ |
| 8.8 | A: reload the ticket page | The photo and its thumbnail appear | ☐ |
| 8.9 | A: change the title; B still has the ticket open and changes the status without reloading | B's change is refused with a "changed since you opened it, reload" message, or applies on top of A's title; nothing is silently lost | ☐ |
| 8.10 | Sign out on both devices, sign back in on the opposite devices (A as Contractor, B as PM) and reload | Every change from 8.1–8.9 is still there | ☐ |

Notes:

---

## 5-minute class demo script

Before the demo: re-run the seed, open the site once to wake the free server,
and sign in as PM in browser 1 and as Contractor in a private window
(browser 2). Have a small JPEG ready.

| Time | Who / where | Do | Say |
|---|---|---|---|
| 0:00 | Browser 1 (sign-in page) | Show the sign-in page; toggle dark mode | "SiteSync is a punch-list tool for construction drawings: React front end, Express API, Supabase Auth, Postgres with row-level security, and Storage." |
| 0:30 | PM → Projects → Harbor House → Sheets | Show the discipline groups; open **A-101** | "Sheets are grouped by discipline. Each upload is a numbered revision kept in a private bucket." |
| 1:00 | Workspace | Zoom and pan; **Place ticket** "Demo: loose handrail", assign Contractor, due tomorrow, no description | "Pins are stored in page coordinates, so they stay in place at any zoom. Only managers create and assign tickets; that rule is enforced in the API and again in the database." |
| 1:45 | Browser 2 (Contractor) → My Tasks | Reload; open the new ticket; set **In Progress**; add the JPEG | "The Contractor sees only tickets assigned to them, with overdue badges in the project's time zone. Photos get a server-made thumbnail." |
| 2:30 | Browser 2 | Draw a markup on layer "Field notes"; point out that **Complete** is not offered | "Contractors can move work forward but can't close it. That is checked by a database trigger, not just hidden in the UI." |
| 3:00 | Browser 1 (PM) → ticket | Reload: status, photo and History are there; mark it **Complete** | "Everything is saved on the server, and the History is written by the database in the same transaction." |
| 3:30 | PM → All tickets → Export report | Filter **Overdue only**; Export PDF; open it | "Managers filter the whole project and export a PDF punch list. It is also stored, and kept 30 days." |
| 4:15 | Sign in as Admin (browser 1) → Admin | Show Pending approvals, roles and the audit log | "New sign-ups wait as Pending until an Admin approves them. Every admin action is audit-logged by triggers." |
| 4:45 | — | Close | "There are about 175 automated tests across the database, API and UI, and CI runs them on every push. Questions?" |

Fallback if the network fails: show `docs/RLS-REVIEW.md` (permission matrix)
and run `npm test` in `database/` to show the RLS tests passing.
