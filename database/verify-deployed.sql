-- Owner-only smoke check of already-deployed SCRUM-14 policies.
-- No passwords, tokens or sign-ins. All synthetic rows are rolled back.
-- Run the whole file; on ANY error issue ROLLBACK before doing anything else.
BEGIN;
DO $$ BEGIN
  IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND (policyname LIKE 's14_%' OR policyname LIKE 's57_%')) <> 12 THEN
    RAISE EXCEPTION 'Expected 12 deployed SiteSync policies';
  END IF;
  IF EXISTS(SELECT 1 FROM auth.users WHERE id::text LIKE 'f1400000-%') THEN
    RAISE EXCEPTION 'Fixture identity prefix already exists; refusing to reuse it';
  END IF;
END $$;
INSERT INTO auth.users(id) VALUES
 ('f1400000-0000-4000-8000-000000000001'),
 ('f1400000-0000-4000-8000-000000000002'),
 ('f1400000-0000-4000-8000-000000000003'),
 ('f1400000-0000-4000-8000-000000000004');
INSERT INTO public.users(user_id,email,display_name,role_id)
SELECT v.id::uuid,v.email,v.label,r.role_id FROM (VALUES
 ('f1400000-0000-4000-8000-000000000001','s14-contractor@example.invalid','Temporary Contractor','Contractor'),
 ('f1400000-0000-4000-8000-000000000002','s14-manager@example.invalid','Temporary Manager','Project Manager'),
 ('f1400000-0000-4000-8000-000000000003','s14-admin@example.invalid','Temporary Admin','Admin'),
 ('f1400000-0000-4000-8000-000000000004','s14-outsider@example.invalid','Temporary Outsider','Admin')
) AS v(id,email,label,role_name) JOIN public.roles r ON r.name=v.role_name;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.users WHERE user_id::text LIKE 'f1400000-%') <> 4 THEN
  RAISE EXCEPTION 'Expected Contractor, Project Manager and Admin role definitions';
 END IF;
END $$;
INSERT INTO public.projects(project_id,name) VALUES
 ('f1400000-0000-4000-8000-000000000101','SCRUM-14 transaction-only smoke test');
INSERT INTO public.project_memberships(project_id,user_id)
SELECT 'f1400000-0000-4000-8000-000000000101'::uuid,user_id FROM public.users
WHERE user_id IN ('f1400000-0000-4000-8000-000000000001','f1400000-0000-4000-8000-000000000002','f1400000-0000-4000-8000-000000000003');
INSERT INTO public.drawings(drawing_id,project_id,title) VALUES
 ('f1400000-0000-4000-8000-000000000201','f1400000-0000-4000-8000-000000000101','Transaction-only plan');
INSERT INTO public.drawing_revisions(revision_id,drawing_id,revision_no,storage_key,mime_type,page_count,size_bytes)
VALUES ('f1400000-0000-4000-8000-000000000301','f1400000-0000-4000-8000-000000000201',1,'scrum14-rollback-only.pdf','application/pdf',2,100);
INSERT INTO public.tickets(ticket_id,revision_id,page_no,x_norm,y_norm,title,description,creator_id,assignee_id)
VALUES ('f1400000-0000-4000-8000-000000000401','f1400000-0000-4000-8000-000000000301',1,0.3,0.5,'Smoke test','Not persisted','f1400000-0000-4000-8000-000000000002','f1400000-0000-4000-8000-000000000001');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1400000-0000-4000-8000-000000000001',true);
DO $$ DECLARE n int; BEGIN
 IF sitesync_authz.current_role_name() <> 'Contractor' THEN RAISE EXCEPTION 'Wrong current role'; END IF;
 SELECT count(*) INTO n FROM public.tickets WHERE ticket_id='f1400000-0000-4000-8000-000000000401';
 IF n <> 1 THEN RAISE EXCEPTION 'Contractor cannot read assigned ticket'; END IF;
 UPDATE public.tickets SET status='Review' WHERE ticket_id='f1400000-0000-4000-8000-000000000401';
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n <> 1 THEN RAISE EXCEPTION 'Contractor cannot update assigned progress'; END IF;
 BEGIN
  UPDATE public.tickets SET title='Forbidden' WHERE ticket_id='f1400000-0000-4000-8000-000000000401';
  RAISE EXCEPTION 'Contractor detail edit unexpectedly allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE public.tickets SET status='Complete' WHERE ticket_id='f1400000-0000-4000-8000-000000000401';
  RAISE EXCEPTION 'Contractor completion unexpectedly allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.comments(ticket_id,author_id,body) VALUES
  ('f1400000-0000-4000-8000-000000000401','f1400000-0000-4000-8000-000000000001','Transaction-only progress');
END $$;
SELECT set_config('request.jwt.claim.sub','f1400000-0000-4000-8000-000000000002',true);
DO $$ DECLARE n int; new_id uuid; BEGIN
 INSERT INTO public.tickets(revision_id,page_no,x_norm,y_norm,title,description,creator_id)
 VALUES ('f1400000-0000-4000-8000-000000000301',2,0.5,0.5,'Created by manager','Transaction-only details',auth.uid()) RETURNING ticket_id INTO new_id;
 IF new_id IS NULL THEN RAISE EXCEPTION 'Manager create/return failed'; END IF;
 UPDATE public.tickets SET status='Complete' WHERE ticket_id='f1400000-0000-4000-8000-000000000401';
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n <> 1 THEN RAISE EXCEPTION 'Manager completion failed'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','f1400000-0000-4000-8000-000000000001',true);
DO $$ DECLARE n int; BEGIN
 UPDATE public.tickets SET status='Review' WHERE ticket_id='f1400000-0000-4000-8000-000000000401';
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n <> 0 THEN RAISE EXCEPTION 'Stale Contractor reopened completed ticket'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','f1400000-0000-4000-8000-000000000003',true);
DO $$ DECLARE n int; BEGIN
 UPDATE public.tickets SET status='Open' WHERE ticket_id='f1400000-0000-4000-8000-000000000401';
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n <> 1 THEN RAISE EXCEPTION 'Admin reopen failed'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','f1400000-0000-4000-8000-000000000004',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.tickets WHERE revision_id='f1400000-0000-4000-8000-000000000301') THEN
  RAISE EXCEPTION 'Nonmember Admin can read fixture tickets';
 END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',true);
ROLLBACK;
SELECT 'Deployed-role smoke checks passed; all fixture rows rolled back' AS verification;
