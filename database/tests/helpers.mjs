// Shared PGlite helpers for migration tests. Local fixtures only.
import { readdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'

const migrations = new URL('../migrations/', import.meta.url)
export const id = number => '00000000-0000-4000-8000-' + String(number).padStart(12, '0')
export const roleIds = { Admin: id(11), 'Project Manager': id(12), Contractor: id(13) }

export async function migrationNames() {
  return (await readdir(migrations)).filter(name => name.endsWith('.sql') && !name.endsWith('.rollback.sql')).sort()
}
export const readMigration = name => readFile(new URL(name, migrations), 'utf8')

// Fresh database with every migration up to and including `last` (or all).
export async function freshDb(last) {
  const db = new PGlite()
  await db.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
  for (const [name, roleId] of Object.entries(roleIds)) await db.query('INSERT INTO public.roles(role_id,name) VALUES ($1,$2)', [roleId, name])
  for (const name of await migrationNames()) {
    await db.exec(await readMigration(name))
    if (last && name.startsWith(last)) break
  }
  return db
}

export async function addUser(db, uid, role, { email, active = true, name } = {}) {
  await db.query('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [uid, email || 'u' + uid.slice(-4) + '@example.test'])
  const roleId = role ? (await db.query('SELECT role_id FROM public.roles WHERE name=$1', [role])).rows[0].role_id : null
  // The sign-up trigger may already have created a Pending profile.
  await db.query(`INSERT INTO public.users(user_id,email,display_name,role_id,is_active) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (user_id) DO UPDATE SET role_id=EXCLUDED.role_id, is_active=EXCLUDED.is_active, display_name=EXCLUDED.display_name`,
  [uid, email || 'u' + uid.slice(-4) + '@example.test', name || 'User ' + uid.slice(-4), roleId, active])
}

// Runs `action` as an authenticated (or anon) user inside a rolled-back transaction.
export async function asUser(db, uid, action, role = 'authenticated') {
  await db.exec('BEGIN')
  try {
    await db.exec('SET LOCAL ROLE ' + role)
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [uid || ''])
    return await action(db)
  } finally { await db.exec('ROLLBACK') }
}

// Expects a statement to fail inside an open transaction without aborting it.
export async function denied(db, sql, params = [], pattern = null) {
  await db.exec('SAVEPOINT denied_check')
  try {
    await assert.rejects(db.query(sql, params), error => pattern ? pattern.test(error.message) || error.code === pattern : ['42501', 'P0001', '23514'].includes(error.code) || /denied|violates|permission/i.test(error.message))
  } finally { await db.exec('ROLLBACK TO SAVEPOINT denied_check') }
}

export async function rows(db, sql, params = []) { return (await db.query(sql, params)).rows }
