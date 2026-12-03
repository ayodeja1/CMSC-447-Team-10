import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const read = name => readFile(new URL(name, import.meta.url), 'utf8')
const schema = await read('./schema.sql')
const permissions = await read('../migrations/20261026_scrum14_ticket_permissions.sql')
const signup = await read('../migrations/20261120_scrum63_signup_profiles.sql')
const rollback = await read('../migrations/20261120_scrum63_signup_profiles.rollback.sql')
const id = number => '00000000-0000-4000-8000-' + String(number).padStart(12, '0')
let db

async function fresh() {
  const instance = new PGlite()
  await instance.exec(schema)
  await instance.query("INSERT INTO public.roles(role_id,name) VALUES ($1,'Admin')", [id(11)])
  await instance.exec(permissions)
  return instance
}
const authUser = (tx, uid, email, meta) => tx.query('INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)', [uid, email, meta === undefined ? null : JSON.stringify(meta)])
const profile = async (tx, uid) => (await tx.query('SELECT u.email,u.display_name,r.name AS role,u.is_active FROM public.users u LEFT JOIN public.roles r ON r.role_id=u.role_id WHERE u.user_id=$1', [uid])).rows[0]
async function rolledBack(action) {
  await db.exec('BEGIN')
  try { return await action(db) } finally { await db.exec('ROLLBACK') }
}

before(async () => { db = await fresh(); await db.exec(signup) })
after(async () => { await db?.close() })

test('sign-up creates an active Pending profile, normalized email and trimmed name', () => rolledBack(async tx => {
  await authUser(tx, id(1), '  New.Person@Example.TEST ', { display_name: '  Pat\nLee  ', role: 'Admin', role_id: id(11) })
  assert.deepEqual(await profile(tx, id(1)), { email: 'new.person@example.test', display_name: 'PatLee', role: 'Pending', is_active: true })
}))

test('missing or blank display names fall back to the email local part, capped at 80 characters', () => rolledBack(async tx => {
  await authUser(tx, id(2), 'casey@example.test', { display_name: '   ' })
  await authUser(tx, id(3), 'drew@example.test')
  await authUser(tx, id(4), 'long@example.test', { display_name: 'x'.repeat(200) })
  assert.equal((await profile(tx, id(2))).display_name, 'casey')
  assert.equal((await profile(tx, id(3))).display_name, 'drew')
  assert.equal((await profile(tx, id(4))).display_name.length, 80)
}))

test('identities without email are skipped and existing profiles never block Auth sign-up', () => rolledBack(async tx => {
  await authUser(tx, id(5), null)
  assert.equal(await profile(tx, id(5)), undefined)
  await authUser(tx, id(6), 'taken@example.test')
  await authUser(tx, id(7), 'TAKEN@example.test')
  assert.equal(await profile(tx, id(7)), undefined)
  assert.equal((await tx.query('SELECT count(*)::int AS n FROM auth.users')).rows[0].n, 3)
}))

test('Pending and Denied users see only their own status and no project data', () => rolledBack(async tx => {
  await tx.query("INSERT INTO auth.users(id) VALUES ($1)", [id(20)])
  await tx.query("INSERT INTO public.users(user_id,email,display_name,role_id) VALUES ($1,'admin@example.test','Admin',$2)", [id(20), id(11)])
  await tx.query("INSERT INTO public.projects(project_id,name) VALUES ($1,'A')", [id(30)])
  await authUser(tx, id(21), 'waiting@example.test', { display_name: 'Waiting' })
  await authUser(tx, id(22), 'rejected@example.test', { display_name: 'Rejected' })
  await tx.query("UPDATE public.users SET role_id=(SELECT role_id FROM public.roles WHERE name='Denied') WHERE user_id=$1", [id(22)])
  await tx.query('INSERT INTO public.project_memberships(project_id,user_id) VALUES ($1,$2),($1,$3),($1,$4)', [id(30), id(20), id(21), id(22)])
  for (const [uid, status] of [[id(21), 'Pending'], [id(22), 'Denied']]) {
    await tx.exec('SAVEPOINT waiting')
    await tx.exec('SET LOCAL ROLE authenticated')
    await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [uid])
    assert.equal((await tx.query('SELECT sitesync_authz.current_role_name() AS role')).rows[0].role, null)
    const own = await tx.query('SELECT u.user_id,r.name FROM public.users u LEFT JOIN public.roles r ON r.role_id=u.role_id')
    assert.deepEqual(own.rows, [{ user_id: uid, name: status }])
    assert.deepEqual((await tx.query('SELECT name FROM public.roles')).rows, [{ name: status }])
    assert.equal((await tx.query('SELECT * FROM public.projects')).rows.length, 0)
    assert.equal((await tx.query('SELECT * FROM public.project_memberships')).rows.length, 0)
    await tx.exec('ROLLBACK TO SAVEPOINT waiting')
  }
}))

test('signed-up users cannot read their role into existence or call the provisioning function', () => rolledBack(async tx => {
  await authUser(tx, id(8), 'self@example.test', { display_name: 'Self' })
  await tx.exec('SET LOCAL ROLE authenticated')
  await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [id(8)])
  assert.equal((await tx.query('SELECT sitesync_authz.current_role_name() AS role')).rows[0].role, null)
  for (const [sql, params] of [
    ["INSERT INTO public.users(user_id,email,display_name) VALUES ($1,'x@example.test','X')", [id(9)]],
    ['UPDATE public.users SET role_id=$1 WHERE user_id=$2', [id(11), id(8)]],
    ['SELECT sitesync_provisioning.create_signup_profile()', []],
  ]) {
    await tx.exec('SAVEPOINT denied')
    await assert.rejects(tx.query(sql, params), error => error.code === '42501')
    await tx.exec('ROLLBACK TO SAVEPOINT denied')
  }
}))

test('migration requires SCRUM-14 and refuses to reapply; rollback keeps profiles and allows reapplication', async () => {
  const bare = new PGlite()
  try {
    await bare.exec(schema)
    await assert.rejects(bare.exec(signup), /SCRUM-14/)
    await bare.exec('ROLLBACK')
  } finally { await bare.close() }
  const isolated = await fresh()
  try {
    await isolated.exec(signup)
    await assert.rejects(isolated.exec(signup), /already exists/)
    await isolated.exec('ROLLBACK')
    await authUser(isolated, id(10), 'kept@example.test')
    await isolated.exec(rollback)
    assert.ok(await profile(isolated, id(10)))
    await authUser(isolated, id(12), 'after@example.test')
    assert.equal(await profile(isolated, id(12)), undefined)
    await isolated.exec(signup)
    await authUser(isolated, id(13), 'again@example.test')
    assert.ok(await profile(isolated, id(13)))
  } finally { await isolated.close() }
})
