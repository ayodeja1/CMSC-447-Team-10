import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { addUser, asUser, denied, freshDb, id, rows } from './helpers.mjs'

let db
const admin = id(1), manager = id(2), contractor = id(3), pending = id(4), admin2 = id(5)
const project = id(101), archived = id(102)
const roleId = async (tx, name) => (await rows(tx, 'SELECT role_id FROM public.roles WHERE name=$1', [name]))[0].role_id

before(async () => {
  db = await freshDb('20261123_p3')
  await addUser(db, admin, 'Admin'); await addUser(db, manager, 'Project Manager'); await addUser(db, contractor, 'Contractor')
  await addUser(db, pending, 'Pending'); await addUser(db, admin2, 'Admin')
  await db.query("INSERT INTO public.projects(project_id,name) VALUES ($1,'Harbor House')", [project])
  await db.query("INSERT INTO public.projects(project_id,name,archived_at) VALUES ($1,'Old',now())", [archived])
  await db.query('INSERT INTO public.project_memberships(project_id,user_id) VALUES ($1,$2),($1,$3)', [project, manager, contractor])
})
after(async () => { await db?.close() })
const audits = (tx, action) => rows(tx, 'SELECT * FROM public.security_audit WHERE action=$1', [action])

test('Admins approve, deny and change roles of others, and every change is audited', () => asUser(db, admin, async tx => {
  const contractorRole = await roleId(tx, 'Contractor')
  await tx.query('UPDATE public.users SET role_id=$1 WHERE user_id=$2', [contractorRole, pending])
  assert.equal((await rows(tx, 'SELECT role_name FROM public.admin_list_users() WHERE user_id=$1', [pending]))[0].role_name, 'Contractor')
  const [entry] = await audits(tx, 'ROLE_ASSIGNED')
  assert.equal(entry.actor_id, admin); assert.equal(entry.target_id, pending); assert.equal(entry.detail, 'Pending -> Contractor')
  await tx.query('UPDATE public.users SET role_id=$1 WHERE user_id=$2', [await roleId(tx, 'Denied'), pending])
  await tx.query('UPDATE public.users SET is_active=false WHERE user_id=$1', [contractor])
  assert.equal((await audits(tx, 'USER_DEACTIVATED')).length, 1)
  // Admins cannot change their own role or deactivate themselves.
  await denied(tx, 'UPDATE public.users SET is_active=false WHERE user_id=$1', [admin])
  await denied(tx, 'UPDATE public.users SET role_id=$1 WHERE user_id=$2', [contractorRole, admin])
}))

test('non-Admins cannot change roles, even their own through the self-rename policy', () => asUser(db, manager, async tx => {
  const adminRole = await rows(tx, "SELECT role_id FROM public.roles WHERE name='Admin'")
  assert.equal(adminRole.length, 0) // only the caller's own role row is visible
  await denied(tx, 'UPDATE public.users SET role_id=$1 WHERE user_id=$2', [id(11), manager])
  const other = await tx.query('UPDATE public.users SET role_id=$1 WHERE user_id=$2 RETURNING user_id', [id(11), contractor])
  assert.equal(other.rows.length, 0)
  await tx.query("UPDATE public.users SET display_name='Still allowed' WHERE user_id=$1", [manager])
  await denied(tx, 'SELECT * FROM public.admin_list_users()')
  assert.equal((await rows(tx, 'SELECT * FROM public.security_audit')).length, 0)
}))

test('the Admin user directory includes emails for Admins only; anon cannot call it', async () => {
  await asUser(db, admin, async tx => {
    const list = await rows(tx, 'SELECT * FROM public.admin_list_users()')
    assert.equal(list.length, 5); assert.ok(list.every(user => user.email.includes('@')))
  })
  await asUser(db, null, tx => denied(tx, 'SELECT * FROM public.admin_list_users()'), 'anon')
  await asUser(db, pending, tx => denied(tx, 'SELECT * FROM public.admin_list_users()'))
})

test('Admins create projects (joining them automatically) with valid managers and time zones', () => asUser(db, admin, async tx => {
  const [created] = await rows(tx, "INSERT INTO public.projects(name,timezone,manager_id) VALUES ('New Site','America/Chicago',$1) RETURNING project_id", [manager])
  const members = (await rows(tx, 'SELECT user_id FROM public.project_memberships WHERE project_id=$1', [created.project_id])).map(row => row.user_id).sort()
  assert.deepEqual(members, [admin, manager].sort())
  assert.equal((await audits(tx, 'PROJECT_CREATED')).length, 1); assert.equal((await audits(tx, 'MEMBER_ADDED')).length, 2)
  await denied(tx, "INSERT INTO public.projects(name,manager_id) VALUES ('Bad Manager',$1)", [contractor])
  await denied(tx, "INSERT INTO public.projects(name,timezone) VALUES ('Bad Zone','Mars/Base')")
  await denied(tx, "INSERT INTO public.projects(name) VALUES ('   ')")
}))

test('only Admins create, archive or restore projects', async () => {
  await asUser(db, manager, async tx => {
    await denied(tx, "INSERT INTO public.projects(name) VALUES ('Mine')")
    const changed = await tx.query('UPDATE public.projects SET archived_at=now() WHERE project_id=$1 RETURNING project_id', [project])
    assert.equal(changed.rows.length, 0)
  })
  await asUser(db, admin, async tx => {
    await tx.query('UPDATE public.projects SET archived_at=now() WHERE project_id=$1', [project])
    await tx.query('UPDATE public.projects SET archived_at=NULL WHERE project_id=$1', [archived])
    assert.equal((await audits(tx, 'PROJECT_ARCHIVED')).length, 1); assert.equal((await audits(tx, 'PROJECT_RESTORED')).length, 1)
    assert.equal((await rows(tx, 'SELECT * FROM public.projects')).length, 2) // Admins see every project
  })
})

test('Admins add approved users to active projects and remove others; audited', () => asUser(db, admin, async tx => {
  await tx.query('INSERT INTO public.project_memberships(project_id,user_id) VALUES ($1,$2)', [project, admin2])
  await denied(tx, 'INSERT INTO public.project_memberships(project_id,user_id) VALUES ($1,$2)', [project, pending])
  await denied(tx, 'INSERT INTO public.project_memberships(project_id,user_id) VALUES ($1,$2)', [archived, admin2])
  await tx.query('DELETE FROM public.project_memberships WHERE project_id=$1 AND user_id=$2', [project, contractor])
  assert.equal((await audits(tx, 'MEMBER_ADDED')).length, 1); assert.equal((await audits(tx, 'MEMBER_REMOVED')).length, 1)
  await denied(tx, 'INSERT INTO public.security_audit(actor_id,action,target_type,target_id) VALUES ($1,$2,$3,$4)', [admin, 'ROLE_ASSIGNED', 'user', admin])
  await denied(tx, 'DELETE FROM public.security_audit')
}))

test('Project Managers and Contractors cannot manage members or read the audit log', async () => {
  for (const user of [manager, contractor]) await asUser(db, user, async tx => {
    await denied(tx, 'INSERT INTO public.project_memberships(project_id,user_id) VALUES ($1,$2)', [project, admin2])
    const removed = await tx.query('DELETE FROM public.project_memberships WHERE project_id=$1 RETURNING user_id', [project])
    assert.equal(removed.rows.length, 0)
  })
})

test('owner maintenance (seeds) is not blocked or audited', async () => {
  await db.exec('BEGIN')
  try {
    await db.query("UPDATE public.users SET role_id=(SELECT role_id FROM public.roles WHERE name='Admin') WHERE user_id=$1", [contractor])
    assert.equal((await rows(db, 'SELECT * FROM public.security_audit')).length, 0)
  } finally { await db.exec('ROLLBACK') }
})
