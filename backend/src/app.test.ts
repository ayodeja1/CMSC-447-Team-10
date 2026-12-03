import test from 'node:test'
import assert from 'node:assert/strict'
import { roleFromName } from './gateway.js'
import { Sessions, sessionId } from './sessions.js'
import { ApiError } from './contracts.js'
import { harness, ids, origin } from './testing/fake.js'

test('missing/expired sessions, waiting accounts and non-members are denied', async () => {
  const f = await harness()
  try {
    for (const [as, expected] of [[undefined, 401], ['expired', 401], ['pending', 403], ['denied', 403], ['outsider', 404]] as const) {
      assert.equal((await f.request('/api/tickets/' + ids.ticket, as, 'PATCH', { status: 'closed' })).response.status, expected, String(as))
    }
    assert.equal((await f.request('/api/revisions/' + ids.otherRevision + '/tickets', 'admin')).response.status, 404)
    assert.equal(f.store.writes, 0)
  } finally { await f.close() }
})

test('Contractors read only assigned tickets and cannot create, edit or complete', async () => {
  const f = await harness()
  try {
    const list = await f.request('/api/revisions/' + ids.revision + '/tickets', 'contractor')
    assert.deepEqual(list.json.tickets.map((item: { id: string }) => item.id), [ids.ticket])
    assert.equal((await f.request('/api/tickets/' + ids.unassigned, 'contractor')).response.status, 404)
    assert.equal((await f.request('/api/tickets/' + ids.unassigned + '/comments', 'contractor', 'POST', { text: 'Other' })).response.status, 404)
    for (const [path, method, data] of [
      ['/api/tickets', 'POST', { revision_id: ids.revision, page_no: 1, x_norm: 0, y_norm: 1, title: 'New', description: 'Details' }],
      ['/api/tickets/' + ids.ticket, 'PATCH', { title: 'Changed' }],
      ['/api/tickets/' + ids.ticket, 'PATCH', { status: 'closed' }],
    ] as const) assert.equal((await f.request(path, 'contractor', method, data)).response.status, 403)
    assert.equal(f.store.writes, 0)
  } finally { await f.close() }
})

test('Contractor progress/comments and manager/admin review actions keep location', async () => {
  const f = await harness()
  try {
    const url = '/api/tickets/' + ids.ticket
    assert.equal((await f.request(url, 'contractor', 'PATCH', { status: 'ready_for_review' })).response.status, 200)
    const result = await f.request(url + '/comments', 'contractor', 'POST', { text: '  Ready  ' })
    assert.equal(result.json.comment.author_id, ids.contractor); assert.equal(result.json.comment.text, 'Ready')
    assert.equal((await f.request(url, 'manager', 'PATCH', { title: 'Inspect door', description: 'Repaired hinge', status: 'closed' })).response.status, 200)
    assert.equal(f.store.tickets.get(ids.ticket)!.x_norm, 0.2)
    assert.equal((await f.request(url, 'contractor', 'PATCH', { status: 'open' })).response.status, 403)
    assert.equal((await f.request(url, 'admin', 'PATCH', { status: 'open' })).response.status, 200)
  } finally { await f.close() }
})

test('forged roles/authors, immutable IDs, invalid fields and limits are refused', async () => {
  const f = await harness()
  try {
    const url = '/api/tickets/' + ids.ticket
    for (const data of [{ role: 'admin' }, { creator_id: ids.admin }, { revision_id: ids.otherRevision }, { x_norm: 0.8 }, {}, { title: ' ' }, { title: null }, { description: 5 }, { title: 'x'.repeat(121) }, { description: 'x'.repeat(4001) }]) {
      assert.equal((await f.request(url, 'admin', 'PATCH', data)).response.status, 400, JSON.stringify(data))
    }
    for (const data of [{ text: 'Hi', author_id: 'forged' }, { text: ' ' }, { text: 'x'.repeat(2001) }]) assert.equal((await f.request(url + '/comments', 'contractor', 'POST', data)).response.status, 400)
    assert.equal((await f.request(url, 'admin', 'PATCH', { status: 'invented' })).response.status, 403)
    assert.equal(f.store.writes, 0)
  } finally { await f.close() }
})

test('creation follows title/description limits, revision page count and archived projects', async () => {
  const f = await harness()
  try {
    const input = { revision_id: ids.revision, page_no: 2, x_norm: 0, y_norm: 1, title: 'x'.repeat(120), description: 'x'.repeat(4000) }
    const result = await f.request('/api/tickets', 'manager', 'POST', input)
    assert.equal(result.response.status, 201); assert.equal(result.json.ticket.creator_id, ids.manager)
    for (const extra of [{ page_no: 0 }, { page_no: 3 }, { x_norm: 1.1 }, { title: null }, { title: 'x'.repeat(121) }, { description: null }, { role: 'admin' }]) {
      assert.equal((await f.request('/api/tickets', 'manager', 'POST', { ...input, ...extra })).response.status, 400)
    }
    // DV-08: the description is optional, whether blank or left out.
    const blank = await f.request('/api/tickets', 'manager', 'POST', { ...input, description: '   ' })
    assert.equal(blank.response.status, 201); assert.equal(blank.json.ticket.description, '')
    const { description: _omitted, ...withoutDescription } = input
    assert.equal((await f.request('/api/tickets', 'manager', 'POST', withoutDescription)).response.status, 201)
    assert.equal((await f.request('/api/tickets/' + blank.json.ticket.id, 'manager', 'PATCH', { description: '' })).response.status, 200)
    assert.equal((await f.request('/api/tickets', 'manager', 'POST', { ...input, revision_id: ids.archivedRevision, page_no: 1 })).response.status, 409)
    assert.equal((await f.request('/api/tickets', 'outsider', 'POST', input)).response.status, 404)
  } finally { await f.close() }
})

test('fresh memberships and stale-write protection stop revoked or concurrent changes', async () => {
  const f = await harness()
  try {
    const url = '/api/tickets/' + ids.ticket
    assert.equal((await f.request(url, 'contractor')).response.status, 200)
    f.store.raceNextUpdate = true
    assert.equal((await f.request(url, 'admin', 'PATCH', { status: 'in_progress' })).response.status, 409)
    f.store.revoke('contractor')
    assert.equal((await f.request(url, 'contractor', 'PATCH', { status: 'in_progress' })).response.status, 404)
    assert.equal(f.store.writes, 0); assert.equal(f.store.tickets.get(ids.ticket)!.status, 'closed')
  } finally { await f.close() }
})

test('opaque protected cookies require same-origin writes and are revoked by logout', async () => {
  const f = await harness()
  try {
    const login = await f.request('/api/session', undefined, 'POST', { email: 'manager@example.test', password: 'test-only-password' }, { origin })
    assert.equal(login.response.status, 200)
    const cookie = login.response.headers.get('set-cookie')!
    assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/); assert.match(cookie, /Secure/)
    assert.ok(!cookie.includes('test-only-password')); assert.deepEqual(login.json, { signedIn: true })
    const headers = { cookie: cookie.split(';')[0] }
    const me = await f.request('/api/me', undefined, 'GET', undefined, headers)
    assert.equal(me.json.user.role, 'project_manager'); assert.equal(me.response.headers.get('cache-control'), 'no-store')
    const url = '/api/tickets/' + ids.ticket
    assert.equal((await f.request(url, undefined, 'PATCH', { status: 'in_progress' }, headers)).response.status, 403)
    assert.equal((await f.request(url, undefined, 'PATCH', { status: 'in_progress' }, { ...headers, origin })).response.status, 200)
    await f.request('/api/session', undefined, 'DELETE', undefined, { ...headers, origin })
    assert.equal((await f.request('/api/me', undefined, 'GET', undefined, headers)).response.status, 401)
  } finally { await f.close() }
})

test('cross-origin logins are denied and failed sign-ins are throttled', async () => {
  const f = await harness()
  try {
    assert.equal((await f.request('/api/session', undefined, 'POST', { email: 'x', password: 'x' }, { origin: 'https://other.example' })).response.status, 403)
    for (let i = 0; i < 10; i++) assert.equal((await f.request('/api/session', undefined, 'POST', { email: 'x', password: 'x' }, { origin })).response.status, 401)
    assert.equal((await f.request('/api/session', undefined, 'POST', { email: 'x', password: 'x' }, { origin })).response.status, 429)
  } finally { await f.close() }
})

test('only the three database role names map to account roles', () => {
  assert.equal(roleFromName('Contractor'), 'contractor')
  assert.equal(roleFromName('Project Manager'), 'project_manager')
  assert.equal(roleFromName('Admin'), 'admin')
  for (const name of ['member', 'viewer', 'Owner', 'Pending', 'Denied', null, ['Admin']]) assert.equal(roleFromName(name), null)
})

test('expired sessions and duplicate cookie names fail closed', () => {
  let now = 1000
  const sessions = new Sessions(() => now)
  const session = sessions.create('not-a-real-token', 2000)
  assert.equal(sessions.get(session.id), 'not-a-real-token')
  assert.equal(sessionId('sitesync_session=' + session.id), session.id)
  assert.equal(sessionId('sitesync_session=' + session.id + '; sitesync_session=' + session.id), undefined)
  now = 2000; assert.equal(sessions.get(session.id), null)
  assert.throws(() => sessions.create('expired', now), ApiError)
})

test('projects list only memberships and need an approved account', async () => {
  const f = await harness()
  try {
    assert.equal((await f.request('/api/projects')).response.status, 401)
    assert.equal((await f.request('/api/projects', 'pending')).response.status, 403)
    assert.deepEqual((await f.request('/api/projects', 'contractor')).json.projects.map((project: { name: string }) => project.name), ['Harbor House', 'Old Job'])
    assert.deepEqual((await f.request('/api/projects', 'outsider')).json.projects.map((project: { name: string }) => project.name), ['Other Site'])
  } finally { await f.close() }
})

test('unknown API routes return JSON 404', async () => {
  const f = await harness()
  try { assert.equal((await f.request('/api/nope', 'admin')).response.status, 404) } finally { await f.close() }
})
