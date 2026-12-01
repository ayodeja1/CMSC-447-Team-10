// Pre-live audit (docs/PRE-LIVE-AUDIT.md): the backend's PostgREST select
// strings, foreign-key embed names, Storage buckets and enum values are checked
// against the real schema (tests/schema.sql + every migration). The backend's
// own tests use fakes, so a typo in "users!tickets_assignee_id_fkey" would only
// show up against a live project.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { freshDb, migrationNames, readMigration, rows } from './helpers.mjs'
import { storageTicketStatuses } from '../../shared/ticketPolicy.mjs'

const backend = new URL('../../backend/src/', import.meta.url)
async function sources() {
  const files = [...(await readdir(backend)).filter(n => n.endsWith('.ts') && !n.endsWith('.test.ts')),
    ...(await readdir(new URL('routes/', backend))).map(n => 'routes/' + n)]
  return Object.fromEntries(await Promise.all(files.map(async n => [n, await readFile(new URL(n, backend), 'utf8')])))
}

// Named selection constants: const x = '...' + '...'
const constantTables = { ticketSelection: 'tickets', sheetSelection: 'drawings', documentSelection: 'documents', mediaSelection: 'media', selection: 'markups' }
function selections(code) {
  const found = []
  for (const match of code.matchAll(/const (\w+) = ((?:'[^']*'\s*\+?\s*)+)/g)) {
    if (constantTables[match[1]]) found.push({ table: constantTables[match[1]], select: [...match[2].matchAll(/'([^']*)'/g)].map(m => m[1]).join('') })
  }
  for (const match of code.matchAll(/\.from\('(\w+)'\)((?:(?!\.from\()[\s\S]){0,400}?)\.select\('([^']*)'/g)) found.push({ table: match[1], select: match[3] })
  return found
}
function split(list) {
  const parts = []; let depth = 0, current = ''
  for (const ch of list) {
    if (ch === ',' && depth === 0) { parts.push(current); current = ''; continue }
    if (ch === '(') depth++
    if (ch === ')') depth--
    current += ch
  }
  if (current) parts.push(current)
  return parts.map(p => p.trim()).filter(Boolean)
}

test('every table, column and foreign-key name the backend selects exists in the migrated schema', async () => {
  const db = await freshDb()
  const columns = new Set((await rows(db, `SELECT c.relname || '.' || a.attname AS k FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND a.attnum > 0 AND NOT a.attisdropped`)).map(r => r.k))
  const fks = new Map((await rows(db, `SELECT conname, conrelid::regclass::text AS src, confrelid::regclass::text AS dst FROM pg_constraint WHERE contype = 'f'`))
    .map(r => [r.conname, [r.src.replace(/^public\./, ''), r.dst.replace(/^public\./, '')]]))
  const problems = []; let checked = 0
  function walk(table, list, where) {
    for (const item of split(list)) {
      const open = item.indexOf('(')
      if (open < 0) { checked++; if (!columns.has(table + '.' + item)) problems.push(`${where}: ${table}.${item} does not exist`); continue }
      const spec = item.slice(0, open).replace(/^\w+:/, '').split('!')
      const target = spec[0], fk = spec.find(p => p.endsWith('_fkey'))
      checked++
      if (!fk) problems.push(`${where}: embed ${target} has no explicit foreign key`)
      else if (!fks.has(fk)) problems.push(`${where}: foreign key ${fk} does not exist`)
      else if (!fks.get(fk).includes(table) || !fks.get(fk).includes(target)) problems.push(`${where}: ${fk} does not join ${table} and ${target}`)
      walk(target, item.slice(open + 1, item.lastIndexOf(')')), where)
    }
  }
  for (const [file, code] of Object.entries(await sources())) for (const { table, select } of selections(code)) walk(table, select, file)
  assert.deepEqual(problems, [])
  assert.ok(checked > 80, 'parsed ' + checked + ' select items')
  await db.close()
})

test('every Storage bucket the backend uses exists and is private', async () => {
  const db = await freshDb()
  const used = new Set()
  for (const code of Object.values(await sources())) {
    for (const match of code.matchAll(/(?:uploadObject|removeObject|signedUrl|downloadObject)\(token, '(\w+)'/g)) used.add(match[1])
  }
  assert.deepEqual([...used].sort(), ['documents', 'drawings', 'media', 'reports'])
  const buckets = await rows(db, 'SELECT id, public FROM storage.buckets ORDER BY id')
  for (const name of used) assert.deepEqual(buckets.find(b => b.id === name), { id: name, public: false }, name)
  await db.close()
})

test('enum values the code writes match the database enums', async () => {
  const db = await freshDb()
  const labels = async type => (await rows(db, `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = $1 ORDER BY e.enumsortorder`, [type])).map(r => r.enumlabel)
  assert.deepEqual(Object.values(storageTicketStatuses), await labels('ticket_status'))
  assert.deepEqual(await labels('media_kind'), ['Photo', 'Video'])
  assert.ok((await labels('markup_kind')).includes('Freehand'))
  const roleNames = (await rows(db, 'SELECT name FROM public.roles ORDER BY name')).map(r => r.name)
  assert.deepEqual(roleNames, ['Admin', 'Contractor', 'Denied', 'Pending', 'Project Manager'])
  await db.close()
})

test('SCRUM-57 can be re-run safely on a database where it was already applied', async () => {
  const db = await freshDb('20261127_p7')
  const s57 = (await migrationNames()).find(n => n.includes('scrum57'))
  await db.exec(await readMigration(s57))
  const policies = await rows(db, "SELECT policyname FROM pg_policies WHERE policyname LIKE 's57_%' ORDER BY 1")
  assert.deepEqual(policies.map(p => p.policyname), ['s57_memberships_read', 's57_memberships_remove'])
  await db.close()
})

test('migrations that must not be re-run refuse cleanly instead of half-applying', async () => {
  const db = await freshDb()
  for (const name of await migrationNames()) {
    const before = (await rows(db, 'SELECT count(*)::int AS n FROM pg_policies'))[0].n
    await assert.rejects(db.exec(await readMigration(name)), /already|review|exists/i, name)
    await db.exec('ROLLBACK').catch(() => undefined)
    assert.equal((await rows(db, 'SELECT count(*)::int AS n FROM pg_policies'))[0].n, before, name)
  }
  await db.close()
})
