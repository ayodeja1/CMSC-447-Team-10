# SCRUM-105 — RLS review against the permission matrix

Source: the policies, grants and triggers after every migration up to
`20261128_p8_rls_review.sql`. The SELECT column is measured, not just read off
the policies: `database/tests/rls-matrix.test.mjs` seeds one row of everything
and counts what each persona can see.

> The SDD text is not in the repository. The rule wording below is taken from
> the requirement IDs cited in the code and docs/DECISIONS.md. Check it against
> the final SDD (see TODO-FOR-HUMAN).

## Personas

| Column | Meaning |
|---|---|
| **Admin** | Active Admin who is a member of the project |
| **PM** | Active Project Manager, member of the project |
| **Contr.** | Active Contractor, member of the project |
| **Pending** | Signed up, not approved. Also covers deactivated users of any role (same result) |
| **Denied** | Rejected account |
| **Outsider** | Approved PM or Contractor who is **not** a member of the project (an Admin outsider is covered under "Admin, global" notes) |
| **Signed out** | `anon` role, no JWT |

## Matrix

Cells list the allowed operations: **S** select, **I** insert, **U** update,
**D** delete, — none. Numbers point to the conditions below the table.

| Table / bucket | Admin | PM | Contr. | Pending | Denied | Outsider | Signed out |
|---|---|---|---|---|---|---|---|
| `roles` | S (all) | S (all) | S own role | S own role | S own role | S (all if PM, own if Contr.) | — |
| `users` (no `email` column granted) | S all ¹, U ² | S peers ³, U own name | S peers ³, U own name | S self, U own name | S self, U own name | S self + own-project peers, U own name | — |
| `project_memberships` | S all, I ⁴, D ⁵ | S own + own projects' | S own | — (**G-1 fixed**) | — (**G-1 fixed**) | S own | — |
| `projects` | S all, I, U ⁶ | S | S | — | — | — | — |
| `drawings` (sheets) | S, I ⁷, U ⁷ | S, I ⁷, U ⁷ | S | — | — | — | — |
| `drawing_revisions` | S, I ⁸ | S, I ⁸ | S | — | — | — | — |
| `tickets` | S, I ⁹, U ¹⁰ | S, I ⁹, U ¹⁰ | S assigned, U ¹¹ | — | — | — | — |
| `comments` | S, I ⁷ | S, I ⁷ | S, I on assigned ⁷ | — | — | — | — |
| `markups` | S, I ⁷, D any ⁷ | S, I ⁷, D any ⁷ | S, I ⁷, D own ⁷ | — | — | — | — |
| `media` | S, I ¹² | S, I ¹² | S, I on assigned ¹² | — | — | — | — |
| `ticket_activity` | S | S | S assigned | — | — | — | — |
| `documents` | S, I ¹³, D ⁷ | S, I ¹³, D ⁷ | S | — | — | — | — |
| `notifications` | S own, U own `read_at` | same | same | same | same | same | — |
| `security_audit` | S (all) | — | — | — | — | — | — |
| `admin_list_users()` RPC | execute | error 42501 | error | error | error | error | not granted |
| Storage `drawings` | S, I ⁷, D ¹⁴ | S, I ⁷, D ¹⁴ | S | — | — | — | — |
| Storage `media` | S, I, D ¹⁴ | S, I, D ¹⁴ | S, I, D ¹⁴ on assigned | — | — | — | — |
| Storage `documents` | S, I ⁷, D ¹⁵ | S, I ⁷, D ¹⁵ | S | — | — | — | — |
| Storage `reports` | S, I; S + D expired ¹⁶ | S, I | — | — | — | — | — |

No role can UPDATE or DELETE `tickets`, `comments`, `media`, `drawing_revisions`,
`ticket_activity` or `security_audit` rows. `ticket_activity`,
`security_audit` and `notifications` rows are written only by `SECURITY DEFINER`
triggers.

**Conditions**

1. Admin management is global (FR-03/FR-05). An Admin who is not a member still
   cannot see project content.
2. `role_id` and `is_active` of *other* users (the trigger also blocks self),
   plus `display_name`.
3. Active users who share a project (`can_read_profile`), plus self.
4. Only approved, active users, and only into a non-archived project.
5. Not their own membership.
6. `name`, `timezone`, `manager_id`, `archived_at`. The manager must be an
   active Project Manager (trigger).
7. Project not archived (`can_write_project`).
8. Uploader is self, the Storage object exists, and the path matches
   `{project}/{drawing}/…` (BR-10). The revision number comes from a trigger.
9. `creator_id` = self, status `Open`, page ≤ page count, active project. The
   assignee is checked by the BR-07 trigger.
10. Any field except identity and placement. Active project.
11. Only `status`, between Open, In Progress and Review, and only on tickets
    assigned to them (guard trigger).
12. The uploader is self, the ticket is readable and its project active, and
    the file exists at `{project}/{ticket}/…`.
13. The uploader is self, the file exists at `{project}/…`, and the project is
    active.
14. Only files that no row references yet (cleanup after a failed insert).
15. Only after the `documents` row is deleted (**G-2 fixed**).
16. Reports older than 30 days in any project (`20261130_p10_report_retention.sql`),
    used by the retention job. `public.expired_reports()` is Admin-only.

## Comparison with the business rules

| Rule (as used in this codebase) | Where it is enforced | Result |
|---|---|---|
| **BR-02** Users reach only projects they belong to | `has_project()` gates every content table and Storage bucket. Admins also need membership for content | ✅ No gap. The measured matrix shows the outsider sees only their own project |
| **BR-03** Contractors see and act only on tickets assigned to them, and cannot create, assign or complete tickets | `s14_tickets_read`, `can_read_ticket()` for comments, media, activity and media objects; `guard_ticket_update` | ✅ No gap. Sheets, revisions, markups and documents stay visible to all members by design (FR-23, DECISIONS Phase 5/7) |
| **FR-04** New accounts get no access until an Admin approves them; Admins can deny or deactivate | `current_role_name()` returns NULL for Pending, Denied and inactive users, so every helper fails closed | ⚠️ **G-1 (fixed).** SCRUM-57 replaced the membership read policy and dropped the "approved role" check, so waiting or deactivated users could list their own memberships. They can still read their own profile, role and notifications and rename themselves; the Pending page needs this |
| **BR-07** The assignee is an active Contractor on the ticket's project; only PMs and Admins assign | `p6_check_assignee` trigger, guard trigger, column grants | ✅ Enforced when a ticket is assigned. See N-2 |
| **BR-10** The file is stored before its row; rows never point at missing files | Insert policies require `object_exists()`; cleanup policies allow only unreferenced files | ⚠️ **G-2 (fixed).** A document's file could be deleted while its row remained |

## Gaps

| ID | Severity | Gap | Status |
|---|---|---|---|
| G-1 | Medium | Pending, Denied and deactivated accounts could SELECT their own `project_memberships` rows (FR-04) | **Fixed** in `20261128_p8_rls_review.sql`. SCRUM-57 now refuses to re-run after it. Tests: `G-1: …`, `RLS SELECT matrix: pending/denied/inactive` |
| G-2 | Low | Managers could delete a document's Storage file while its row still existed, leaving a broken document | **Fixed** in the same migration. Test: `G-2: …` |
| N-1 | Info | If an approved member is later set to Pending or Denied, project peers still see that person's display name (not their access) | Accepted. The Admin should also remove the person's memberships |
| N-2 | Low | Removing a Contractor from a project, or changing their role, does not unassign their open tickets. They lose access at once, but the ticket still names them until a PM reassigns it | Accepted. All tickets filters by contractor, so the PM can find and reassign these tickets. Blocking the removal would stop Admins from offboarding people quickly |
| N-3 | Info | Admins can change other users' display names (the p3 update policy plus the p2 column grant) | Accepted. Admin-only and not covered by a rule |
| N-4 | Info | Signed Storage URLs work for anyone who has the link, for 15 minutes (SDD 3.2) | By design |

Rollback: `20261128_p8_rls_review.rollback.sql` restores the previous policies
exactly. `npm run build` in `database/` applies it and then reapplies the
migration.
