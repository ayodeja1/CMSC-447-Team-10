-- Stop creating sign-up profiles. Existing auth.users and public.users rows are kept.
-- The Pending/Denied role rows are kept because profiles may still reference them,
-- so roles_name_check stays widened to allow them.
BEGIN;
DROP TRIGGER s63_create_signup_profile ON auth.users;
DROP FUNCTION sitesync_provisioning.create_signup_profile();
-- RESTRICT is intentional: fail transactionally if unrelated dependencies appeared.
DROP SCHEMA sitesync_provisioning;
DROP POLICY s63_roles_read_own ON public.roles;
DROP POLICY s63_users_read_self ON public.users;
COMMIT;
