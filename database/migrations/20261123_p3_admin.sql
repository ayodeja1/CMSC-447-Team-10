-- Phase 3 (S9 Admin): approve/deny users, change roles, create/archive projects,
-- manage members, and an append-only security audit log (SDD FR-03, FR-05, FR-06,
-- FR-26). Admin management is global; project *content* still needs membership.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Apply through a trusted migration owner with BYPASSRLS';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND policyname = 'p2_users_update_self') THEN
    RAISE EXCEPTION 'Apply 20261122_p2_profile_self_update.sql first';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'sitesync_app') THEN
    RAISE EXCEPTION 'sitesync_app already exists; review migration history';
  END IF;
  -- An SDD-defined security_audit table may already exist; it is reused, but
  -- not if it already has access policies that would combine with ours.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'security_audit') THEN
    RAISE EXCEPTION 'public.security_audit already has policies; review them before applying';
  END IF;
END
$preflight$;

-- Private helper schema (not exposed through the Data API).
CREATE SCHEMA sitesync_app;
REVOKE ALL ON SCHEMA sitesync_app FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA sitesync_app TO authenticated;

CREATE FUNCTION sitesync_app.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$ SELECT COALESCE(sitesync_authz.current_role_name() = 'Admin', false) $fn$;

-- True for the trusted owner running maintenance SQL (SQL Editor, seeds).
CREATE FUNCTION sitesync_app.is_owner_maintenance()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $fn$
  SELECT (SELECT auth.uid()) IS NULL AND EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls))
$fn$;

-- Created here, or reused if the SDD table already exists (SDD 3.1 columns).
CREATE TABLE IF NOT EXISTS public.security_audit (
  audit_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES public.users (user_id) ON DELETE RESTRICT,
  action varchar(40) NOT NULL,
  target_type varchar(30) NOT NULL CHECK (target_type IN ('user','project')),
  target_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.security_audit ADD COLUMN IF NOT EXISTS detail varchar(200);
DO $audit_columns$
DECLARE check_name text;
BEGIN
  IF (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid = 'public.security_audit'::regclass AND NOT attisdropped
      AND attname IN ('audit_id','actor_id','action','target_type','target_id','occurred_at','detail')) <> 7 THEN
    RAISE EXCEPTION 'public.security_audit does not have the SDD columns (audit_id, actor_id, action, target_type, target_id, occurred_at)';
  END IF;
  -- Replace any existing action check with the full list this app writes.
  FOR check_name IN SELECT conname FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.security_audit'::regclass AND contype = 'c' AND pg_catalog.pg_get_constraintdef(oid) LIKE '%action%'
  LOOP EXECUTE pg_catalog.format('ALTER TABLE public.security_audit DROP CONSTRAINT %I', check_name); END LOOP;
END
$audit_columns$;
ALTER TABLE public.security_audit ADD CONSTRAINT security_audit_action_check
  CHECK (action IN ('ROLE_ASSIGNED','USER_DEACTIVATED','USER_REACTIVATED','PROJECT_CREATED','PROJECT_ARCHIVED','PROJECT_RESTORED','MEMBER_ADDED','MEMBER_REMOVED'));
CREATE INDEX IF NOT EXISTS security_audit_time_idx ON public.security_audit (occurred_at DESC);
CREATE INDEX IF NOT EXISTS security_audit_actor_idx ON public.security_audit (actor_id);
ALTER TABLE public.security_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.security_audit TO authenticated;
CREATE POLICY p3_audit_admin_read ON public.security_audit FOR SELECT TO authenticated
  USING ((SELECT sitesync_app.is_admin()));

-- Writes an audit row for the signed-in caller; owner maintenance is not audited.
CREATE FUNCTION sitesync_app.audit(action text, target_type text, target uuid, detail text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RETURN; END IF;
  INSERT INTO public.security_audit (actor_id, action, target_type, target_id, detail)
  VALUES ((SELECT auth.uid()), action, target_type, target, pg_catalog.left(detail, 200));
END
$fn$;

-- ---- Users: Admins change other users' role and active flag ----
GRANT UPDATE (role_id, is_active) ON public.users TO authenticated;
-- UPDATE also needs the row to be readable; column grants still hide email.
CREATE POLICY p3_users_admin_read ON public.users FOR SELECT TO authenticated
  USING ((SELECT sitesync_app.is_admin()));
CREATE POLICY p3_users_admin_update ON public.users FOR UPDATE TO authenticated
  USING ((SELECT sitesync_app.is_admin()) AND user_id <> (SELECT auth.uid()))
  WITH CHECK ((SELECT sitesync_app.is_admin()) AND user_id <> (SELECT auth.uid()));
CREATE POLICY p3_roles_admin_read ON public.roles FOR SELECT TO authenticated
  USING ((SELECT sitesync_app.is_admin()));

-- Policies apply per row, not per column, so a trigger keeps role/active
-- changes Admin-only even though p2 lets users update their own row.
CREATE FUNCTION sitesync_app.guard_user_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $fn$
BEGIN
  IF sitesync_app.is_owner_maintenance() THEN RETURN NEW; END IF;
  IF (NEW.user_id, NEW.email, NEW.created_at) IS DISTINCT FROM (OLD.user_id, OLD.email, OLD.created_at) THEN
    RAISE EXCEPTION 'User identity is immutable here' USING ERRCODE = '42501';
  END IF;
  IF (NEW.role_id, NEW.is_active) IS DISTINCT FROM (OLD.role_id, OLD.is_active)
     AND (NOT sitesync_app.is_admin() OR OLD.user_id = (SELECT auth.uid())) THEN
    RAISE EXCEPTION 'Only an Admin can change another user''s role or access' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER p3_guard_user_update BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION sitesync_app.guard_user_update();

CREATE FUNCTION sitesync_app.audit_user_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  IF NEW.role_id IS DISTINCT FROM OLD.role_id THEN
    PERFORM sitesync_app.audit('ROLE_ASSIGNED', 'user', NEW.user_id,
      COALESCE((SELECT r.name FROM public.roles r WHERE r.role_id = OLD.role_id), 'none') || ' -> ' ||
      COALESCE((SELECT r.name FROM public.roles r WHERE r.role_id = NEW.role_id), 'none'));
  END IF;
  IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    PERFORM sitesync_app.audit(CASE WHEN NEW.is_active THEN 'USER_REACTIVATED' ELSE 'USER_DEACTIVATED' END, 'user', NEW.user_id);
  END IF;
  RETURN NULL;
END
$fn$;
CREATE TRIGGER p3_audit_user_update AFTER UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION sitesync_app.audit_user_update();

-- Admin-only user directory (with emails). A reviewed RPC is used instead of
-- granting users.email, which would expose colleagues' emails to every member.
CREATE FUNCTION public.admin_list_users()
RETURNS TABLE (user_id uuid, email text, display_name text, role_name text, is_active boolean, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  IF NOT sitesync_app.is_admin() THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT u.user_id, u.email::text, u.display_name::text, r.name::text, u.is_active, u.created_at
    FROM public.users u LEFT JOIN public.roles r ON r.role_id = u.role_id ORDER BY u.created_at, u.user_id;
END
$fn$;
REVOKE ALL ON FUNCTION public.admin_list_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;

-- ---- Projects: Admins create, rename and archive/restore ----
GRANT INSERT (name, timezone, manager_id), UPDATE (name, timezone, manager_id, archived_at) ON public.projects TO authenticated;
CREATE POLICY p3_projects_admin_read ON public.projects FOR SELECT TO authenticated USING ((SELECT sitesync_app.is_admin()));
CREATE POLICY p3_projects_admin_create ON public.projects FOR INSERT TO authenticated WITH CHECK ((SELECT sitesync_app.is_admin()) AND archived_at IS NULL);
CREATE POLICY p3_projects_admin_update ON public.projects FOR UPDATE TO authenticated
  USING ((SELECT sitesync_app.is_admin())) WITH CHECK ((SELECT sitesync_app.is_admin()));

CREATE FUNCTION sitesync_app.guard_project()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  IF NEW.manager_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.manager_id IS DISTINCT FROM OLD.manager_id) AND NOT EXISTS (
    SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
    WHERE u.user_id = NEW.manager_id AND u.is_active AND r.name = 'Project Manager'
  ) THEN RAISE EXCEPTION 'The project manager must be an active Project Manager' USING ERRCODE = '23514'; END IF;
  IF pg_catalog.btrim(NEW.timezone) = '' OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = NEW.timezone) THEN
    RAISE EXCEPTION 'Unknown time zone' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER p3_guard_project BEFORE INSERT OR UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION sitesync_app.guard_project();

CREATE FUNCTION sitesync_app.after_project_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM sitesync_app.audit('PROJECT_CREATED', 'project', NEW.project_id, NEW.name);
    -- The creating Admin (and the named manager) join the project so it is usable.
    IF (SELECT auth.uid()) IS NOT NULL THEN
      INSERT INTO public.project_memberships (project_id, user_id) VALUES (NEW.project_id, (SELECT auth.uid())) ON CONFLICT DO NOTHING;
    END IF;
    IF NEW.manager_id IS NOT NULL THEN
      INSERT INTO public.project_memberships (project_id, user_id) VALUES (NEW.project_id, NEW.manager_id) ON CONFLICT DO NOTHING;
    END IF;
  ELSIF NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN
    PERFORM sitesync_app.audit(CASE WHEN NEW.archived_at IS NULL THEN 'PROJECT_RESTORED' ELSE 'PROJECT_ARCHIVED' END, 'project', NEW.project_id, NEW.name);
  END IF;
  RETURN NULL;
END
$fn$;
CREATE TRIGGER p3_after_project_change AFTER INSERT OR UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION sitesync_app.after_project_change();

-- ---- Memberships: Admins add/remove members of any active project ----
-- Definer lookup so the check is not limited by the Admin's own profile visibility.
CREATE FUNCTION sitesync_app.is_approved_user(target uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
    WHERE u.user_id = target AND u.is_active AND r.name IN ('Admin','Project Manager','Contractor'))
$fn$;
GRANT INSERT (project_id, user_id) ON public.project_memberships TO authenticated;
CREATE POLICY p3_memberships_admin_read ON public.project_memberships FOR SELECT TO authenticated USING ((SELECT sitesync_app.is_admin()));
CREATE POLICY p3_memberships_admin_add ON public.project_memberships FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT sitesync_app.is_admin())
    AND EXISTS (SELECT 1 FROM public.projects p WHERE p.project_id = project_memberships.project_id AND p.archived_at IS NULL)
    AND sitesync_app.is_approved_user(user_id)
  );
CREATE POLICY p3_memberships_admin_remove ON public.project_memberships FOR DELETE TO authenticated
  USING ((SELECT sitesync_app.is_admin()) AND user_id <> (SELECT auth.uid()));

CREATE FUNCTION sitesync_app.audit_membership()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM sitesync_app.audit('MEMBER_ADDED', 'project', NEW.project_id, NEW.user_id::text);
  ELSE
    PERFORM sitesync_app.audit('MEMBER_REMOVED', 'project', OLD.project_id, OLD.user_id::text);
  END IF;
  RETURN NULL;
END
$fn$;
CREATE TRIGGER p3_audit_membership AFTER INSERT OR DELETE ON public.project_memberships
FOR EACH ROW EXECUTE FUNCTION sitesync_app.audit_membership();

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sitesync_app FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sitesync_app.is_admin(), sitesync_app.is_owner_maintenance(), sitesync_app.is_approved_user(uuid) TO authenticated;

COMMIT;
