import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { freshDb, rows } from './helpers.mjs'

const seedSql = await readFile(new URL('../seed/test-project.sql', import.meta.url), 'utf8')
// Works whatever emails are currently typed into section 1 of the seed.
const emails = { Admin: 'a@t.test', 'Project Manager': 'pm@t.test', Contractor: 'c@t.test', Pending: 'p@t.test' }
const withEmail = (email) => Object.keys(emails).reduce((sql, role) =>
  sql.replace(new RegExp(`\\('${role}',(\\s*)'[^']*'`), `('${role}',$1'${typeof email === 'function' ? email(role) : email}'`), seedSql)
const filled = withEmail(role => emails[role])
const placeholders = withEmail(role => role.toLowerCase().replace(' ', '') + '.REPLACE-ME@example.com')

test('seed refuses placeholders, fills every feature and is idempotent', async () => {
  const db = await freshDb()
  try {
    for (const email of Object.values(emails)) await db.query('INSERT INTO auth.users(id,email) VALUES (gen_random_uuid(),$1)', [email])
    await assert.rejects(db.exec(placeholders), /placeholder emails/)
    const counts = async () => Object.fromEntries(await Promise.all(['users', 'projects', 'project_memberships', 'drawings', 'drawing_revisions', 'tickets', 'comments', 'markups', 'ticket_activity', 'notifications']
      .map(async table => [table, (await rows(db, `SELECT count(*)::int AS n FROM public.${table}`))[0].n])))
    const report = (await db.exec(filled)).at(-1).rows
    const first = await counts()
    assert.deepEqual({ ...first, notifications: undefined }, { users: 4, projects: 1, project_memberships: 3, drawings: 3, drawing_revisions: 2, tickets: 6, comments: 3, markups: 2, ticket_activity: 6, notifications: undefined })
    assert.ok(first.notifications >= 5)
    const statuses = (await rows(db, 'SELECT DISTINCT status::text FROM public.tickets ORDER BY 1')).map(row => row.status)
    assert.deepEqual(statuses, ['Complete', 'In Progress', 'Open', 'Review'])
    assert.equal(report.filter(row => row.item === 'ticket' && row.detail.includes('[OVERDUE]')).length, 1)
    assert.equal(report.filter(row => row.item === 'upload this file').length, 2)
    assert.deepEqual(report.filter(row => row.item === 'account').map(row => row.role).sort(), ['Admin', 'Contractor', 'Pending', 'Project Manager'])
    assert.deepEqual((await rows(db, "SELECT DISTINCT discipline FROM public.drawings ORDER BY 1")).map(row => row.discipline), ['Architectural', 'Structural'])
    // Re-run after a tester changes things: rows are reset, not duplicated.
    await db.query("UPDATE public.tickets SET title='changed' WHERE ticket_id='5e3d0000-0000-4000-8000-000000000401'")
    await db.exec(filled)
    const second = await counts()
    assert.deepEqual({ ...second, notifications: undefined }, { ...first, notifications: undefined })
    assert.equal(second.notifications, first.notifications)
    assert.equal((await rows(db, "SELECT title FROM public.tickets WHERE ticket_id='5e3d0000-0000-4000-8000-000000000401'"))[0].title, 'Patch drywall at corridor')
  } finally { await db.close() }
})
