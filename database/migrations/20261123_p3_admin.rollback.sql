-- Removes Phase 3 admin access. Projects, memberships and role values created
-- through it are kept, and so is the audit table with its rows.
BEGIN;
DROP TRIGGER p3_audit_membership ON public.project_memberships;
DROP POLICY p3_memberships_admin_remove ON public.project_memberships;
DROP POLICY p3_memberships_admin_add ON public.project_memberships;
DROP POLICY p3_memberships_admin_read ON public.project_memberships;
REVOKE INSERT (project_id, user_id) ON public.project_memberships FROM authenticated;
DROP TRIGGER p3_after_project_change ON public.projects;
DROP TRIGGER p3_guard_project ON public.projects;
DROP POLICY p3_projects_admin_update ON public.projects;
DROP POLICY p3_projects_admin_create ON public.projects;
DROP POLICY p3_projects_admin_read ON public.projects;
REVOKE INSERT (name, timezone, manager_id), UPDATE (name, timezone, manager_id, archived_at) ON public.projects FROM authenticated;
DROP FUNCTION public.admin_list_users();
DROP TRIGGER p3_audit_user_update ON public.users;
DROP TRIGGER p3_guard_user_update ON public.users;
DROP POLICY p3_roles_admin_read ON public.roles;
DROP POLICY p3_users_admin_update ON public.users;
DROP POLICY p3_users_admin_read ON public.users;
REVOKE UPDATE (role_id, is_active) ON public.users FROM authenticated;
-- The audit table may predate this migration (SDD schema), so it is kept with
-- its rows; only this migration's access rules are removed.
DROP POLICY p3_audit_admin_read ON public.security_audit;
REVOKE ALL ON public.security_audit FROM authenticated;
DROP FUNCTION sitesync_app.audit_membership();
DROP FUNCTION sitesync_app.is_approved_user(uuid);
DROP FUNCTION sitesync_app.after_project_change();
DROP FUNCTION sitesync_app.guard_project();
DROP FUNCTION sitesync_app.audit_user_update();
DROP FUNCTION sitesync_app.guard_user_update();
DROP FUNCTION sitesync_app.audit(text, text, uuid, text);
DROP FUNCTION sitesync_app.is_owner_maintenance();
DROP FUNCTION sitesync_app.is_admin();
DROP SCHEMA sitesync_app;
COMMIT;
