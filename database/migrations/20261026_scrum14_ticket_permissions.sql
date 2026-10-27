-- SCRUM-14 ticket permission migration. Apply once per target database.
-- One-time transactional migration; no users, memberships, or role assignments
-- are created. Only the eight listed application tables receive access.
BEGIN;

DO $preflight$
DECLARE target text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Apply through a trusted migration owner with BYPASSRLS';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated') AND (rolsuper OR rolbypassrls)
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles r ON r.oid = m.member
    WHERE r.rolname IN ('anon','authenticated')
  ) THEN RAISE EXCEPTION 'Review inherited or bypass privileges on application roles'; END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'sitesync_authz') THEN
    RAISE EXCEPTION 'sitesync_authz already exists; review migration history instead of overwriting it';
  END IF;
  FOREACH target IN ARRAY ARRAY['roles','users','project_memberships','projects','drawings','drawing_revisions','tickets','comments']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = target AND c.relkind = 'r' AND c.relrowsecurity
    ) THEN RAISE EXCEPTION 'Expected existing RLS-enabled public.%', target; END IF;
    IF EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute a
      JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      CROSS JOIN LATERAL pg_catalog.aclexplode(a.attacl) acl
      WHERE n.nspname = 'public' AND c.relname = target AND a.attnum > 0
        AND (acl.grantee = 0 OR acl.grantee IN (
          SELECT oid FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated')
        ))
    ) THEN RAISE EXCEPTION 'Existing column-level privileges on public.% need review', target; END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = target) THEN
      RAISE EXCEPTION 'Existing policies on public.% need review; refusing to combine permissive rules', target;
    END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef
  ) THEN RAISE EXCEPTION 'Review exposed SECURITY DEFINER functions before enabling table access'; END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('v','m')
  ) THEN RAISE EXCEPTION 'Review exposed public views before enabling table access'; END IF;
END
$preflight$;

CREATE SCHEMA sitesync_authz;
REVOKE ALL ON SCHEMA sitesync_authz FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA sitesync_authz TO authenticated;

-- Helpers return only current-caller role/permission booleans, never row data.
-- The private schema must not be added to the Supabase exposed API schemas.
CREATE FUNCTION sitesync_authz.current_role_name()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT r.name::text FROM public.users u
  JOIN public.roles r ON r.role_id = u.role_id
  WHERE u.user_id = (SELECT auth.uid()) AND u.is_active = true
    AND r.name IN ('Contractor', 'Project Manager', 'Admin')
$fn$;

CREATE FUNCTION sitesync_authz.has_project(project uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT sitesync_authz.current_role_name() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.project_memberships m
    WHERE m.user_id = (SELECT auth.uid()) AND m.project_id = project
  )
$fn$;

CREATE FUNCTION sitesync_authz.can_read_profile(target_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT sitesync_authz.current_role_name() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.users target WHERE target.user_id = target_user
      AND target.is_active = true AND (
        target.user_id = (SELECT auth.uid()) OR EXISTS (
          SELECT 1 FROM public.project_memberships own_membership
          JOIN public.project_memberships peer_membership
            ON peer_membership.project_id = own_membership.project_id
          WHERE own_membership.user_id = (SELECT auth.uid())
            AND peer_membership.user_id = target.user_id
        )
      )
  )
$fn$;

CREATE FUNCTION sitesync_authz.can_read_revision(revision uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.drawing_revisions r JOIN public.drawings d ON d.drawing_id = r.drawing_id
    WHERE r.revision_id = revision AND sitesync_authz.has_project(d.project_id)
  )
$fn$;

CREATE FUNCTION sitesync_authz.can_write_revision(revision uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.drawing_revisions r JOIN public.drawings d ON d.drawing_id = r.drawing_id
    JOIN public.projects p ON p.project_id = d.project_id
    WHERE r.revision_id = revision AND p.archived_at IS NULL
      AND sitesync_authz.has_project(d.project_id)
  )
$fn$;

CREATE FUNCTION sitesync_authz.can_read_ticket(ticket uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.tickets t WHERE t.ticket_id = ticket
      AND sitesync_authz.can_read_revision(t.revision_id)
      AND (sitesync_authz.current_role_name() IN ('Project Manager','Admin')
        OR (sitesync_authz.current_role_name() = 'Contractor' AND t.assignee_id = (SELECT auth.uid())))
  )
$fn$;

CREATE FUNCTION sitesync_authz.guard_ticket_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $fn$
BEGIN
  -- Trusted owner maintenance is separate from authenticated application access.
  IF (SELECT auth.uid()) IS NULL AND EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN RETURN NEW; END IF;
  IF sitesync_authz.current_role_name() IS NULL OR NOT sitesync_authz.can_write_revision(OLD.revision_id) THEN
    RAISE EXCEPTION 'Ticket write access denied' USING ERRCODE = '42501';
  END IF;
  IF (NEW.ticket_id, NEW.revision_id, NEW.page_no, NEW.x_norm, NEW.y_norm,
      NEW.creator_id, NEW.assignee_id, NEW.due_date, NEW.created_at)
     IS DISTINCT FROM
     (OLD.ticket_id, OLD.revision_id, OLD.page_no, OLD.x_norm, OLD.y_norm,
      OLD.creator_id, OLD.assignee_id, OLD.due_date, OLD.created_at) THEN
    RAISE EXCEPTION 'Ticket identity, placement and assignment are immutable here' USING ERRCODE = '42501';
  END IF;
  IF sitesync_authz.current_role_name() = 'Contractor' THEN
    IF OLD.assignee_id IS DISTINCT FROM (SELECT auth.uid())
      OR OLD.status = 'Complete' OR NEW.status = 'Complete'
      OR (NEW.title, NEW.description) IS DISTINCT FROM (OLD.title, OLD.description) THEN
      RAISE EXCEPTION 'Contractors may only update assigned open-ticket progress' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END
$fn$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sitesync_authz FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sitesync_authz.current_role_name(),
  sitesync_authz.has_project(uuid), sitesync_authz.can_read_profile(uuid),
  sitesync_authz.can_read_revision(uuid), sitesync_authz.can_write_revision(uuid),
  sitesync_authz.can_read_ticket(uuid) TO authenticated;

-- Remove default broad privileges on this scope, then grant only used columns.
REVOKE ALL ON TABLE public.roles, public.users, public.project_memberships,
  public.projects, public.drawings, public.drawing_revisions, public.tickets,
  public.comments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.roles TO authenticated;
GRANT SELECT (user_id, display_name, role_id, is_active) ON public.users TO authenticated;
GRANT SELECT ON public.project_memberships, public.projects, public.drawings,
  public.drawing_revisions, public.tickets, public.comments TO authenticated;
GRANT INSERT (revision_id,page_no,x_norm,y_norm,title,description,status,creator_id)
  ON public.tickets TO authenticated;
GRANT UPDATE (title,description,status) ON public.tickets TO authenticated;
GRANT INSERT (ticket_id,author_id,body) ON public.comments TO authenticated;

CREATE POLICY s14_roles_read ON public.roles FOR SELECT TO authenticated
  USING (name = (SELECT sitesync_authz.current_role_name()));
CREATE POLICY s14_users_read ON public.users FOR SELECT TO authenticated
  USING (sitesync_authz.can_read_profile(user_id));
CREATE POLICY s14_memberships_read ON public.project_memberships FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT sitesync_authz.current_role_name()) IS NOT NULL);
CREATE POLICY s14_projects_read ON public.projects FOR SELECT TO authenticated
  USING (sitesync_authz.has_project(project_id));
CREATE POLICY s14_drawings_read ON public.drawings FOR SELECT TO authenticated
  USING (sitesync_authz.has_project(project_id));
CREATE POLICY s14_revisions_read ON public.drawing_revisions FOR SELECT TO authenticated
  USING (sitesync_authz.can_read_revision(revision_id));
CREATE POLICY s14_tickets_read ON public.tickets FOR SELECT TO authenticated
  USING (
    sitesync_authz.can_read_revision(revision_id)
    AND ((SELECT sitesync_authz.current_role_name()) IN ('Project Manager','Admin')
      OR ((SELECT sitesync_authz.current_role_name()) = 'Contractor' AND assignee_id = (SELECT auth.uid())))
  );
CREATE POLICY s14_tickets_create ON public.tickets FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT sitesync_authz.current_role_name()) IN ('Project Manager','Admin')
    AND sitesync_authz.can_write_revision(revision_id)
    AND creator_id = (SELECT auth.uid()) AND assignee_id IS NULL AND status = 'Open'
    AND page_no <= (SELECT r.page_count FROM public.drawing_revisions r WHERE r.revision_id = tickets.revision_id)
  );
CREATE POLICY s14_tickets_update ON public.tickets FOR UPDATE TO authenticated
  USING (
    sitesync_authz.can_read_ticket(ticket_id) AND sitesync_authz.can_write_revision(revision_id)
    AND ((SELECT sitesync_authz.current_role_name()) IN ('Project Manager','Admin')
      OR (assignee_id = (SELECT auth.uid()) AND status <> 'Complete'))
  )
  WITH CHECK (
    sitesync_authz.can_write_revision(revision_id)
    AND ((SELECT sitesync_authz.current_role_name()) IN ('Project Manager','Admin')
      OR ((SELECT sitesync_authz.current_role_name()) = 'Contractor'
        AND assignee_id = (SELECT auth.uid()) AND status <> 'Complete'))
  );
CREATE POLICY s14_comments_read ON public.comments FOR SELECT TO authenticated
  USING (sitesync_authz.can_read_ticket(ticket_id));
CREATE POLICY s14_comments_create ON public.comments FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (SELECT auth.uid()) AND sitesync_authz.can_read_ticket(ticket_id)
    AND EXISTS (SELECT 1 FROM public.tickets t WHERE t.ticket_id = comments.ticket_id
      AND sitesync_authz.can_write_revision(t.revision_id))
  );

CREATE TRIGGER s14_guard_ticket_update BEFORE UPDATE ON public.tickets
FOR EACH ROW EXECUTE FUNCTION sitesync_authz.guard_ticket_update();

COMMIT;
