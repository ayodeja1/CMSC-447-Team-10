import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
const migration = await readFile(new URL('../migrations/20261026_scrum14_ticket_permissions.sql', import.meta.url), 'utf8')
const memberMigration = await readFile(new URL('../migrations/20261027_scrum57_plan_member_removal.sql', import.meta.url), 'utf8')
const id = number => '00000000-0000-4000-8000-' + String(number).padStart(12, '0')
const admin = id(1), manager = id(2), contractor = id(3), peer = id(4), outsiderAdmin = id(5), inactive = id(6), unknown = id(7), noMembership = id(8)
const projectA = id(101), projectB = id(102), archivedProject = id(103)
const drawingA = id(201), drawingB = id(202), drawingArchived = id(203)
const revisionA = id(301), revisionB = id(302), revisionArchived = id(303)
const ticketA = id(401), ticketPeer = id(402), ticketB = id(403), ticketArchived = id(404)
let db

async function seed(db) {
  await db.query("INSERT INTO public.roles(role_id,name) VALUES ($1,'Admin'),($2,'Project Manager'),($3,'Contractor')", [id(11), id(12), id(13)])
  for (const [uid, role, active] of [[admin,11,true],[manager,12,true],[contractor,13,true],[peer,13,true],[outsiderAdmin,11,true],[inactive,13,false],[unknown,null,true],[noMembership,12,true]]) {
    await db.query('INSERT INTO auth.users(id) VALUES ($1)', [uid])
    await db.query('INSERT INTO public.users(user_id,email,display_name,role_id,is_active) VALUES ($1,$2,$3,$4,$5)', [uid, 'person' + uid.slice(-3) + '@example.test', 'Person ' + uid.slice(-3), role ? id(role) : null, active])
  }
  await db.query("INSERT INTO public.projects(project_id,name,archived_at) VALUES ($1,'A',NULL),($2,'B',NULL),($3,'Archived',now())", [projectA,projectB,archivedProject])
  for (const uid of [admin,manager,contractor,peer,inactive,unknown]) {
    await db.query('INSERT INTO public.project_memberships(project_id,user_id) VALUES ($1,$2),($3,$2)', [projectA,uid,archivedProject])
  }
  await db.query('INSERT INTO public.project_memberships(project_id,user_id) VALUES ($1,$2)', [projectB,outsiderAdmin])
  for (const [drawing, project, revision] of [[drawingA,projectA,revisionA],[drawingB,projectB,revisionB],[drawingArchived,archivedProject,revisionArchived]]) {
    await db.query("INSERT INTO public.drawings(drawing_id,project_id,title) VALUES ($1,$2,'Floor plan')", [drawing,project])
    await db.query("INSERT INTO public.drawing_revisions(revision_id,drawing_id,revision_no,storage_key,mime_type,page_count,size_bytes) VALUES ($1,$2,1,$3,'application/pdf',2,100)", [revision,drawing,revision+'.pdf'])
  }
  for (const [ticket, revision, assigned, author] of [[ticketA,revisionA,contractor,manager],[ticketPeer,revisionA,peer,manager],[ticketB,revisionB,outsiderAdmin,outsiderAdmin],[ticketArchived,revisionArchived,contractor,manager]]) {
    await db.query("INSERT INTO public.tickets(ticket_id,revision_id,page_no,x_norm,y_norm,title,description,creator_id,assignee_id) VALUES ($1,$2,1,0.3,0.5,'Door','Hinge repair',$3,$4)", [ticket,revision,author,assigned])
  }
  for (const [ticket, author] of [[ticketA,manager],[ticketPeer,peer],[ticketB,outsiderAdmin]]) {
    await db.query("INSERT INTO public.comments(ticket_id,author_id,body) VALUES ($1,$2,'Existing comment')", [ticket,author])
  }
}
before(async () => {
  db = new PGlite()
  await db.exec(schema)
  await seed(db)
  await db.exec(migration)
  await db.exec(memberMigration)
})
after(async () => { await db?.close() })
async function asUser(uid, action, role = 'authenticated') {
  await db.exec('BEGIN')
  try {
    await db.exec('SET LOCAL ROLE ' + role)
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [uid || ''])
    return await action(db)
  } finally { await db.exec('ROLLBACK') }
}
const forbidden = operation => assert.rejects(operation, error => error.code === '42501')
const insert = (tx, author, revision = revisionA, extra = '') => tx.query(
  "INSERT INTO public.tickets(revision_id,page_no,x_norm,y_norm,title,description,creator_id,status) VALUES ($1,1,0.4,0.5,'New','Details',$2,'Open') " + extra,
  [revision,author],
)

test('anonymous users cannot read data or execute private authorization helpers', async () => {
  await asUser(null, async tx => forbidden(tx.query('SELECT * FROM public.tickets')), 'anon')
  await asUser(null, async tx => forbidden(tx.query('SELECT sitesync_authz.current_role_name()')), 'anon')
  await asUser(null, async tx => assert.equal((await tx.query('SELECT ticket_id FROM public.tickets')).rows.length, 0))
})

test('inactive, unknown-role and nonmember accounts see no project or ticket data', async () => {
  for (const uid of [inactive,unknown,noMembership]) {
    await asUser(uid, async tx => {
      assert.equal((await tx.query('SELECT project_id FROM public.projects')).rows.length, 0)
      assert.equal((await tx.query('SELECT ticket_id FROM public.tickets')).rows.length, 0)
    })
    await asUser(uid, async tx => forbidden(insert(tx,uid)))
  }
})

test('global Admin role does not bypass project membership', async () => {
  await asUser(outsiderAdmin, async tx => {
    const tickets = (await tx.query('SELECT ticket_id FROM public.tickets')).rows.map(row => row.ticket_id)
    assert.deepEqual(tickets,[ticketB])
    assert.equal((await tx.query('SELECT revision_id FROM public.drawing_revisions WHERE revision_id=$1',[revisionA])).rows.length,0)
  })
  await asUser(outsiderAdmin, async tx => forbidden(insert(tx,outsiderAdmin)))
})

test('only a project Admin can remove another plan member', async () => {
  await asUser(manager, async tx => assert.equal((await tx.query('DELETE FROM public.project_memberships WHERE project_id=$1 AND user_id=$2 RETURNING user_id', [projectA, peer])).rows.length, 0))
  await asUser(admin, async tx => {
    assert.ok((await tx.query('SELECT user_id FROM public.project_memberships WHERE project_id=$1', [projectA])).rows.length > 1)
    assert.equal((await tx.query('DELETE FROM public.project_memberships WHERE project_id=$1 AND user_id=$2 RETURNING user_id', [projectA, peer])).rows[0].user_id, peer)
    assert.equal((await tx.query('DELETE FROM public.project_memberships WHERE project_id=$1 AND user_id=$2 RETURNING user_id', [projectA, admin])).rows.length, 0)
  })
  await asUser(outsiderAdmin, async tx => assert.equal((await tx.query('DELETE FROM public.project_memberships WHERE project_id=$1 AND user_id=$2 RETURNING user_id', [projectA, peer])).rows.length, 0))
})

test('Contractors read only assigned tickets/comments while managers see their project', async () => {
  await asUser(contractor, async tx => {
    assert.deepEqual((await tx.query('SELECT ticket_id FROM public.tickets ORDER BY ticket_id')).rows.map(row=>row.ticket_id),[ticketA,ticketArchived])
    assert.deepEqual((await tx.query('SELECT DISTINCT ticket_id FROM public.comments')).rows.map(row=>row.ticket_id),[ticketA])
  })
  await asUser(manager, async tx => {
    assert.deepEqual((await tx.query('SELECT ticket_id FROM public.tickets ORDER BY ticket_id')).rows.map(row=>row.ticket_id),[ticketA,ticketPeer,ticketArchived])
  })
})

test('identity joins work without exposing email or allowing self-promotion', async () => {
  await asUser(contractor, async tx => {
    const profile = await tx.query('SELECT u.user_id,r.name FROM public.users u JOIN public.roles r ON r.role_id=u.role_id WHERE u.user_id=$1',[contractor])
    assert.equal(profile.rows[0].name,'Contractor')
    const names = (await tx.query('SELECT user_id,display_name FROM public.users')).rows
    assert.ok(names.some(row=>row.user_id===manager))
    assert.ok(!names.some(row=>row.user_id===outsiderAdmin))
  })
  await asUser(contractor, tx=>forbidden(tx.query('SELECT email FROM public.users WHERE user_id=$1',[contractor])))
  await asUser(contractor, tx=>forbidden(tx.query('UPDATE public.users SET role_id=$1 WHERE user_id=$2',[id(11),contractor])))
  await asUser(contractor, tx=>forbidden(tx.query('INSERT INTO public.project_memberships(project_id,user_id) VALUES ($1,$2)',[projectB,contractor])))
  await asUser(admin, async tx=>assert.equal((await tx.query('DELETE FROM public.project_memberships WHERE user_id=$1 RETURNING user_id',[contractor])).rows[0].user_id,contractor))
})

test('managers/admins can create within their project with database-generated IDs', async () => {
  for (const uid of [manager,admin]) {
    await asUser(uid, async tx => {
      const created = await insert(tx,uid,revisionA,'RETURNING ticket_id,creator_id')
      assert.equal(created.rows.length,1)
      assert.equal(created.rows[0].creator_id,uid)
    })
  }
  await asUser(contractor,tx=>forbidden(insert(tx,contractor)))
  await asUser(manager,tx=>forbidden(insert(tx,outsiderAdmin)))
  await asUser(manager,tx=>forbidden(insert(tx,manager,revisionB)))
  await asUser(manager,tx=>forbidden(tx.query("INSERT INTO public.tickets(revision_id,page_no,x_norm,y_norm,title,description,creator_id,status) VALUES ($1,3,0,0,'Bad page','Details',$2,'Open')",[revisionA,manager])))
})

test('Contractors can update assigned progress but not details, completion, or others', async () => {
  await asUser(contractor, async tx => {
    const result=await tx.query("UPDATE public.tickets SET status='Review' WHERE ticket_id=$1 RETURNING status",[ticketA])
    assert.equal(result.rows[0].status,'Review')
    assert.equal((await tx.query("UPDATE public.tickets SET status='Review' WHERE ticket_id=$1 RETURNING ticket_id",[ticketPeer])).rows.length,0)
  })
  await asUser(contractor,tx=>forbidden(tx.query("UPDATE public.tickets SET status='Complete' WHERE ticket_id=$1",[ticketA])))
  await asUser(contractor,tx=>forbidden(tx.query("UPDATE public.tickets SET title='Forged' WHERE ticket_id=$1",[ticketA])))
})

test('manager edits/completion and Admin reopen work without changing immutable fields', async () => {
  await asUser(manager, async tx => {
    const result=await tx.query("UPDATE public.tickets SET title='Inspect hinge',description='Repaired',status='Complete' WHERE ticket_id=$1 RETURNING title,status,page_no",[ticketA])
    assert.equal(result.rows[0].status,'Complete'); assert.equal(result.rows[0].page_no,1)
  })
  await asUser(admin, async tx => {
    await tx.query("UPDATE public.tickets SET status='Complete' WHERE ticket_id=$1",[ticketA])
    assert.equal((await tx.query("UPDATE public.tickets SET status='Open' WHERE ticket_id=$1 RETURNING status",[ticketA])).rows[0].status,'Open')
  })
  for (const field of ['assignee_id','creator_id','revision_id']) {
    await asUser(manager,tx=>forbidden(tx.query('UPDATE public.tickets SET '+field+'=$1 WHERE ticket_id=$2',[id(999),ticketA])))
  }
})

test('the update trigger still protects immutable fields if a broad UPDATE grant is accidentally added', async () => {
  await db.exec('BEGIN')
  try {
    await db.exec('GRANT UPDATE ON public.tickets TO authenticated')
    await db.exec('SET LOCAL ROLE authenticated')
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[manager])
    await forbidden(db.query('UPDATE public.tickets SET assignee_id=$1 WHERE ticket_id=$2',[peer,ticketA]))
  } finally { await db.exec('ROLLBACK') }
})

test('archived projects remain readable but deny ticket and comment writes', async () => {
  await asUser(manager,async tx=>assert.equal((await tx.query('SELECT ticket_id FROM public.tickets WHERE ticket_id=$1',[ticketArchived])).rows.length,1))
  await asUser(manager,tx=>forbidden(insert(tx,manager,revisionArchived)))
  await asUser(manager,async tx=>assert.equal((await tx.query("UPDATE public.tickets SET status='Complete' WHERE ticket_id=$1 RETURNING ticket_id",[ticketArchived])).rows.length,0))
  await asUser(contractor,tx=>forbidden(tx.query("INSERT INTO public.comments(ticket_id,author_id,body) VALUES ($1,$2,'Archived')",[ticketArchived,contractor])))
})

test('comments enforce the real author and ticket scope, with no comment edit/delete access', async () => {
  await asUser(contractor,async tx=>{
    const result=await tx.query("INSERT INTO public.comments(ticket_id,author_id,body) VALUES ($1,$2,'Started') RETURNING comment_id",[ticketA,contractor])
    assert.equal(result.rows.length,1)
  })
  await asUser(contractor,tx=>forbidden(tx.query("INSERT INTO public.comments(ticket_id,author_id,body) VALUES ($1,$2,'Forged')",[ticketA,manager])))
  await asUser(contractor,tx=>forbidden(tx.query("INSERT INTO public.comments(ticket_id,author_id,body) VALUES ($1,$2,'Other')",[ticketPeer,contractor])))
  await asUser(manager,tx=>forbidden(tx.query("UPDATE public.comments SET body='Rewritten'")))
  await asUser(admin,tx=>forbidden(tx.query('DELETE FROM public.comments')))
})

test('current role/membership/profile changes affect the next statement without trusting JWT role claims', async () => {
  await db.exec('BEGIN')
  try {
    await db.exec('SET LOCAL ROLE authenticated')
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[contractor])
    await db.query("SELECT set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:'Admin'})])
    assert.equal((await db.query('SELECT sitesync_authz.current_role_name() AS role')).rows[0].role,'Contractor')
    await db.exec('RESET ROLE')
    await db.query('DELETE FROM public.project_memberships WHERE project_id=$1 AND user_id=$2',[projectA,contractor])
    await db.exec('SET LOCAL ROLE authenticated')
    assert.equal((await db.query('SELECT ticket_id FROM public.tickets WHERE ticket_id=$1',[ticketA])).rows.length,0)
    await db.exec('RESET ROLE')
    await db.query('UPDATE public.users SET is_active=false WHERE user_id=$1',[contractor])
    await db.exec('SET LOCAL ROLE authenticated')
    assert.equal((await db.query('SELECT sitesync_authz.current_role_name() AS role')).rows[0].role,null)
    assert.equal((await db.query('SELECT ticket_id FROM public.tickets')).rows.length,0)
  } finally { await db.exec('ROLLBACK') }
})

test('a completed ticket cannot be reopened by a stale Contractor request', async () => {
  await db.exec('BEGIN')
  try {
    await db.query("UPDATE public.tickets SET status='Complete' WHERE ticket_id=$1",[ticketA])
    await db.exec('SET LOCAL ROLE authenticated')
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[contractor])
    const result=await db.query("UPDATE public.tickets SET status='Review' WHERE ticket_id=$1 RETURNING ticket_id",[ticketA])
    assert.equal(result.rows.length,0)
    await db.exec('RESET ROLE')
    assert.equal((await db.query('SELECT status FROM public.tickets WHERE ticket_id=$1',[ticketA])).rows[0].status,'Complete')
  } finally { await db.exec('ROLLBACK') }
})

test('migration refuses existing policies rather than broadening or replacing them', async () => {
  const isolated = new PGlite()
  try {
    await isolated.exec(schema)
    await isolated.exec('CREATE POLICY existing_rule ON public.tickets FOR SELECT TO authenticated USING (true)')
    await assert.rejects(isolated.exec(migration),/Existing policies/)
    await isolated.exec('ROLLBACK')
    assert.equal((await isolated.query("SELECT nspname FROM pg_namespace WHERE nspname='sitesync_authz'")).rows.length,0)
  } finally { await isolated.close() }
})

test('private helpers are not exposed as public RPC functions and grants are least-privilege', async () => {
  const functions=await db.query("SELECT p.proname,p.prosecdef,p.proconfig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='sitesync_authz'")
  assert.equal(functions.rows.length,7)
  for (const fn of functions.rows) assert.ok(fn.proconfig.some(value=>value.startsWith('search_path=')))
  await asUser(contractor,tx=>forbidden(tx.query('SELECT sitesync_authz.guard_ticket_update()')))
  await asUser(admin,tx=>forbidden(tx.query('DELETE FROM public.tickets')))
  await asUser(admin,tx=>forbidden(tx.query("INSERT INTO public.roles(role_id,name) VALUES ($1,'Owner')",[id(99)])))
})

test('migration refuses pre-existing column grants that could otherwise expose private fields', async () => {
  const isolated = new PGlite()
  try {
    await isolated.exec(schema)
    await isolated.exec('GRANT SELECT(email) ON public.users TO authenticated')
    await assert.rejects(isolated.exec(migration),/column-level privileges/)
    await isolated.exec('ROLLBACK')
    assert.equal((await isolated.query("SELECT nspname FROM pg_namespace WHERE nspname='sitesync_authz'")).rows.length,0)
  } finally { await isolated.close() }
})

test('rollback restores default deny, preserves data and permits a clean reapplication', async () => {
  const isolated = new PGlite()
  try {
    await isolated.exec(schema); await seed(isolated); await isolated.exec(migration)
    const before=(await isolated.query('SELECT count(*)::int AS count FROM public.tickets')).rows[0].count
    const rollback=await readFile(new URL('../migrations/20261026_scrum14_ticket_permissions.rollback.sql',import.meta.url),'utf8')
    await isolated.exec(rollback)
    assert.equal((await isolated.query('SELECT count(*)::int AS count FROM public.tickets')).rows[0].count,before)
    assert.equal((await isolated.query("SELECT has_table_privilege('authenticated','public.tickets','SELECT') AS allowed")).rows[0].allowed,false)
    assert.equal((await isolated.query("SELECT relrowsecurity FROM pg_class WHERE oid='public.tickets'::regclass")).rows[0].relrowsecurity,true)
    await isolated.exec(migration)
    assert.equal((await isolated.query("SELECT count(*)::int AS count FROM pg_policies WHERE schemaname='public' AND policyname LIKE 's14_%'")).rows[0].count,11)
  } finally { await isolated.close() }
})


test('migration refuses public definer RPCs, views and unsafe application roles', async () => {
  for (const setup of [
    "CREATE FUNCTION public.unsafe_rpc() RETURNS int LANGUAGE sql SECURITY DEFINER AS 'SELECT 1'",
    'CREATE VIEW public.unsafe_ticket_view AS SELECT * FROM public.tickets',
    'ALTER ROLE authenticated BYPASSRLS',
    'CREATE ROLE inherited_access; GRANT inherited_access TO authenticated',
  ]) {
    const isolated = new PGlite()
    try {
      await isolated.exec(schema)
      await isolated.exec(setup)
      await assert.rejects(isolated.exec(migration), /SECURITY DEFINER|public views|inherited or bypass/)
      await isolated.exec('ROLLBACK')
      assert.equal((await isolated.query("SELECT nspname FROM pg_namespace WHERE nspname='sitesync_authz'")).rows.length, 0)
    } finally { await isolated.close() }
  }
})

test('completed tickets allow scoped follow-up comments without reopening', async () => {
  await db.exec('BEGIN')
  try {
    await db.query("UPDATE public.tickets SET status='Complete' WHERE ticket_id=$1", [ticketA])
    await db.exec('SET LOCAL ROLE authenticated')
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [contractor])
    const result = await db.query("INSERT INTO public.comments(ticket_id,author_id,body) VALUES ($1,$2,'Follow-up') RETURNING comment_id", [ticketA, contractor])
    assert.equal(result.rows.length, 1)
    assert.equal((await db.query('SELECT status FROM public.tickets WHERE ticket_id=$1', [ticketA])).rows[0].status, 'Complete')
  } finally { await db.exec('ROLLBACK') }
})


test('deployed smoke script exercises real roles and rolls back every synthetic row', async () => {
  const before = (await db.query('SELECT (SELECT count(*) FROM auth.users)::int AS users, (SELECT count(*) FROM public.tickets)::int AS tickets')).rows[0]
  const smoke = await readFile(new URL('../verify-deployed.sql', import.meta.url), 'utf8')
  const results = await db.exec(smoke)
  assert.match(results.at(-1).rows[0].verification, /checks passed/)
  const after = (await db.query('SELECT (SELECT count(*) FROM auth.users)::int AS users, (SELECT count(*) FROM public.tickets)::int AS tickets')).rows[0]
  assert.deepEqual(after, before)
  assert.equal((await db.query("SELECT count(*)::int AS count FROM auth.users WHERE id::text LIKE 'f1400000-%'")).rows[0].count, 0)
})
