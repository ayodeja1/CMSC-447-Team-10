BEGIN;
DROP POLICY p2_users_update_self ON public.users;
REVOKE UPDATE (display_name) ON public.users FROM authenticated;
COMMIT;
