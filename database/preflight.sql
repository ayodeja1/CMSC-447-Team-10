-- Read-only SCRUM-14 catalog checks. This does not apply the migration.
BEGIN READ ONLY;
SELECT json_build_object(
 'public_definer_functions', (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef),
 'public_views', (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('v','m')),
 'existing_scope_policies', (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('roles','users','project_memberships','projects','drawings','drawing_revisions','tickets','comments')),
 'existing_helper_schema', (SELECT count(*) FROM pg_namespace WHERE nspname='sitesync_authz'),
 'scope_rls_tables', (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity AND c.relname IN ('roles','users','project_memberships','projects','drawings','drawing_revisions','tickets','comments')),
 'unsafe_app_roles', (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated') AND (rolsuper OR rolbypassrls)),
 'app_role_memberships', (SELECT count(*) FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN ('anon','authenticated')),
 'scope_column_grants', (SELECT count(*) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(a.attacl) acl WHERE n.nspname='public' AND c.relname IN ('roles','users','project_memberships','projects','drawings','drawing_revisions','tickets','comments') AND a.attnum>0 AND (acl.grantee=0 OR acl.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated')))),
 'owner_bypass', (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname=current_user)
) AS permission_preflight;
COMMIT;
