-- Restore default-deny access; no data/user/membership rows are deleted.
-- Use only to roll back this migration before unrelated permission changes.
BEGIN;
REVOKE ALL ON TABLE public.roles, public.users, public.project_memberships,
  public.projects, public.drawings, public.drawing_revisions, public.tickets,
  public.comments FROM PUBLIC, anon, authenticated;
REVOKE SELECT (user_id,display_name,role_id,is_active) ON public.users FROM authenticated;
REVOKE INSERT (revision_id,page_no,x_norm,y_norm,title,description,status,creator_id)
  ON public.tickets FROM authenticated;
REVOKE UPDATE (title,description,status) ON public.tickets FROM authenticated;
REVOKE INSERT (ticket_id,author_id,body) ON public.comments FROM authenticated;

DROP POLICY s14_comments_create ON public.comments;
DROP POLICY s14_comments_read ON public.comments;
DROP POLICY s14_tickets_update ON public.tickets;
DROP POLICY s14_tickets_create ON public.tickets;
DROP POLICY s14_tickets_read ON public.tickets;
DROP POLICY s14_revisions_read ON public.drawing_revisions;
DROP POLICY s14_drawings_read ON public.drawings;
DROP POLICY s14_projects_read ON public.projects;
DROP POLICY s14_memberships_read ON public.project_memberships;
DROP POLICY s14_users_read ON public.users;
DROP POLICY s14_roles_read ON public.roles;
DROP TRIGGER s14_guard_ticket_update ON public.tickets;

REVOKE ALL ON SCHEMA sitesync_authz FROM authenticated;
DROP FUNCTION sitesync_authz.guard_ticket_update();
DROP FUNCTION sitesync_authz.can_read_ticket(uuid);
DROP FUNCTION sitesync_authz.can_write_revision(uuid);
DROP FUNCTION sitesync_authz.can_read_revision(uuid);
DROP FUNCTION sitesync_authz.can_read_profile(uuid);
DROP FUNCTION sitesync_authz.has_project(uuid);
DROP FUNCTION sitesync_authz.current_role_name();
-- RESTRICT is intentional: fail transactionally if unrelated dependencies appeared.
DROP SCHEMA sitesync_authz;
COMMIT;
