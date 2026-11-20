import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { addUser, asUser, denied, freshDb, id, readMigration, rows } from './helpers.mjs'

let db
const me = id(1), other = id(2)
before(async () => {
  db = await freshDb('20261122_p2')
  await addUser(db, me, 'Contractor', { name: 'Old Name' }); await addUser(db, other, 'Admin', { name: 'Other' })
})
after(async () => { await db?.close() })

test('users can rename themselves but not change role, activity or anyone else', () => asUser(db, me, async tx => {
  await tx.query("UPDATE public.users SET display_name='New Name' WHERE user_id=$1", [me])
  assert.equal((await rows(tx, 'SELECT display_name FROM public.users WHERE user_id=$1', [me]))[0].display_name, 'New Name')
  await denied(tx, 'UPDATE public.users SET role_id=$1 WHERE user_id=$2', [id(11), me])
  await denied(tx, 'UPDATE public.users SET is_active=false WHERE user_id=$1', [me])
  const changed = await tx.query("UPDATE public.users SET display_name='Hacked' WHERE user_id=$1 RETURNING user_id", [other])
  assert.equal(changed.rows.length, 0)
  await denied(tx, "UPDATE public.users SET display_name='  ' WHERE user_id=$1", [me])
}))

test('anonymous callers cannot rename anyone; rollback removes the grant', async () => {
  await asUser(db, null, tx => denied(tx, "UPDATE public.users SET display_name='x'"), 'anon')
  await db.exec(await readMigration('20261122_p2_profile_self_update.rollback.sql'))
  await asUser(db, me, tx => denied(tx, "UPDATE public.users SET display_name='x' WHERE user_id=$1", [me]))
  await db.exec(await readMigration('20261122_p2_profile_self_update.sql'))
})
