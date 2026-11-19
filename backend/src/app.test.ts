import test from 'node:test'
import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import { createApp } from './app.js'
import { roleFromName } from './gateway.js'
import { Sessions, sessionId } from './sessions.js'
import { ApiError, type Actor, type Gateway, type Ticket } from './contracts.js'
import type { TicketRole } from '../../shared/ticketPolicy.mjs'

const revision = '11111111-1111-4111-8111-111111111111'
const otherRevision = '22222222-2222-4222-8222-222222222222'
const ticketId = '33333333-3333-4333-8333-333333333333'
const userId = '44444444-4444-4444-8444-444444444444'
const otherTicketId = '55555555-5555-4555-8555-555555555555'
const origin = 'http://127.0.0.1:5173'
function fixture() {
  let ticket: Ticket = { id: ticketId, revision_id: revision, page_no: 1, x_norm: 0.2, y_norm: 0.5, title: 'Repair door', description: 'Door hinge', status: 'open', creator_id: userId, assignee_id: userId, comments: [] }
  let writes = 0, revoked = false, raced = false
  const actor = (role: TicketRole | null): Actor => ({ id: userId, roles: role && !revoked ? { [revision]: role } : {}, labels: { [revision]: 'Ground floor' }, pageCounts: { [revision]: 2 } })
  const gateway: Gateway = {
    async signIn(email, password) {
      if (email !== 'manager@example.test' || password !== 'test-only-password') throw new ApiError(401, 'Email or password is incorrect')
      return { token: 'manager', expiresAt: Date.now() + 60000 }
    },
    async authenticate(token) {
      if (token === 'manager') return actor('project_manager')
      if (token === 'contractor') return actor('contractor')
      if (token === 'admin') return actor('admin')
      if (token === 'outsider') return actor(null)
      if (token === 'preview') return actor('member')
      throw new ApiError(401, 'Session expired')
    },
    async list() { return [structuredClone(ticket), { ...structuredClone(ticket), id: otherTicketId, assignee_id: null }] },
    async find(_token, id) { return id === ticketId ? structuredClone(ticket) : id === otherTicketId ? { ...structuredClone(ticket), id, assignee_id: null } : null },
    async create(_token, input, author) { writes++; ticket = { ...ticket, ...input, creator_id: author }; return structuredClone(ticket) },
    async update(_token, previous, patch) {
      if (raced) { ticket.status = 'closed'; throw new ApiError(409, 'Ticket changed') }
      assert.equal(previous.status, ticket.status); writes++; ticket = { ...ticket, ...patch }; return structuredClone(ticket)
    },
    async comment(_token, _ticket, text, author, role) {
      writes++; const comment = { id: otherTicketId, text, author_id: author, author_role: role, author_label: 'Test participant' }
      ticket.comments.push(comment); return comment
    },
    async listMembers() { return [{ id: userId, label: 'Test participant', role: 'Contractor' }] },
    async removeMember(_token, _revision, user) { if (user !== userId) throw new ApiError(404, 'Missing'); writes++ },
  }
  return { gateway, writes: () => writes, ticket: () => ticket, revoke: () => { revoked = true }, race: () => { raced = true } }
}
async function setup() {
  const f = fixture()
  const server: Server = await new Promise(resolve => { const listening = createApp(f.gateway, { origin, secureCookies: true }).listen(0, '127.0.0.1', () => resolve(listening)) })
  const address = server.address(); assert.ok(address && typeof address !== 'string')
  const request = async (path: string, role?: string, method = 'GET', data?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch('http://127.0.0.1:' + address.port + path, { method,
      headers: { ...(role ? { authorization: 'Bearer ' + role } : {}), ...(data !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      body: data !== undefined ? JSON.stringify(data) : undefined })
    return { response, json: await response.json() }
  }
  return { ...f, request, close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())) }
}
test('missing/expired sessions, absent membership and preview aliases deny account access', async () => {
  const f = await setup()
  try {
    for (const [role, expected] of [[undefined, 401], ['expired', 401], ['outsider', 403], ['preview', 403]] as const) {
      assert.equal((await f.request('/api/tickets/' + ticketId, role, 'PATCH', { status: 'closed' })).response.status, expected)
    }
    assert.equal((await f.request('/api/revisions/' + otherRevision + '/tickets', 'admin')).response.status, 403)
    assert.equal(f.writes(), 0)
  } finally { await f.close() }
})
test('Contractors read only assigned tickets and cannot create/edit/complete', async () => {
  const f = await setup()
  try {
    const list = await f.request('/api/revisions/' + revision + '/tickets', 'contractor')
    assert.deepEqual(list.json.tickets.map((item: Ticket) => item.id), [ticketId])
    assert.equal((await f.request('/api/tickets/' + otherTicketId, 'contractor')).response.status, 404)
    assert.equal((await f.request('/api/tickets/' + otherTicketId + '/comments', 'contractor', 'POST', { text: 'Other' })).response.status, 404)
    for (const [path, method, data] of [
      ['/api/tickets', 'POST', { revision_id: revision, page_no: 1, x_norm: 0, y_norm: 1, title: 'New', description: 'Details' }],
      ['/api/tickets/' + ticketId, 'PATCH', { title: 'Changed' }],
      ['/api/tickets/' + ticketId, 'PATCH', { status: 'closed' }],
    ] as const) assert.equal((await f.request(path, 'contractor', method, data)).response.status, 403)
    assert.equal(f.writes(), 0)
  } finally { await f.close() }
})
test('Contractor progress/comments and manager/admin review actions preserve immutable location', async () => {
  const f = await setup()
  try {
    const url = '/api/tickets/' + ticketId
    assert.equal((await f.request(url, 'contractor', 'PATCH', { status: 'ready_for_review' })).response.status, 200)
    const result = await f.request(url + '/comments', 'contractor', 'POST', { text: '  Ready  ' })
    assert.equal(result.json.comment.author_id, userId); assert.equal(result.json.comment.text, 'Ready')
    assert.equal((await f.request(url, 'manager', 'PATCH', { title: 'Inspect door', description: 'Repaired hinge', status: 'closed' })).response.status, 200)
    assert.equal(f.ticket().x_norm, 0.2); assert.equal(f.ticket().page_no, 1)
    assert.equal((await f.request(url, 'contractor', 'PATCH', { status: 'open' })).response.status, 403)
    assert.equal((await f.request(url, 'admin', 'PATCH', { status: 'open' })).response.status, 200)
  } finally { await f.close() }
})
test('forged roles/authors, immutable IDs, invalid fields and database-limit violations are refused', async () => {
  const f = await setup()
  try {
    const url = '/api/tickets/' + ticketId
    for (const data of [{ role: 'admin' }, { creator_id: userId }, { revision_id: otherRevision }, { x_norm: 0.8 }, {}, { title: ' ' }, { title: null }, { description: null }, { description: '' }, { title: 'x'.repeat(121) }, { description: 'x'.repeat(4001) }]) {
      assert.equal((await f.request(url, 'admin', 'PATCH', data)).response.status, 400)
    }
    for (const data of [{ text: 'Hi', author_id: 'forged' }, { text: ' ' }, { text: 'x'.repeat(2001) }]) assert.equal((await f.request(url + '/comments', 'contractor', 'POST', data)).response.status, 400)
    assert.equal((await f.request(url, 'admin', 'PATCH', { status: 'invented' })).response.status, 403)
    assert.equal(f.writes(), 0)
  } finally { await f.close() }
})
test('creation matches observed title/description limits and revision page count', async () => {
  const f = await setup()
  try {
    const input = { revision_id: revision, page_no: 2, x_norm: 0, y_norm: 1, title: 'x'.repeat(120), description: 'x'.repeat(4000) }
    const result = await f.request('/api/tickets', 'manager', 'POST', input)
    assert.equal(result.response.status, 201); assert.equal(result.json.ticket.creator_id, userId)
    for (const extra of [{ page_no: 0 }, { page_no: 3 }, { x_norm: 1.1 }, { title: null }, { title: 'x'.repeat(121) }, { description: '' }, { description: null }, { role: 'admin' }]) {
      assert.equal((await f.request('/api/tickets', 'manager', 'POST', { ...input, ...extra })).response.status, 400)
    }
  } finally { await f.close() }
})
test('fresh memberships and stale-write protection prevent revoked or concurrent changes', async () => {
  const f = await setup()
  try {
    const url = '/api/tickets/' + ticketId
    assert.equal((await f.request(url, 'contractor')).response.status, 200)
    f.race(); assert.equal((await f.request(url, 'admin', 'PATCH', { status: 'in_progress' })).response.status, 409)
    f.revoke(); assert.equal((await f.request(url, 'contractor', 'PATCH', { status: 'in_progress' })).response.status, 403)
    assert.equal(f.writes(), 0); assert.equal(f.ticket().status, 'closed')
  } finally { await f.close() }
})
test('opaque protected cookies require same-origin writes and are revoked by logout', async () => {
  const f = await setup()
  try {
    const login = await f.request('/api/session', undefined, 'POST', { email: 'manager@example.test', password: 'test-only-password' }, { origin })
    assert.equal(login.response.status, 200)
    const cookie = login.response.headers.get('set-cookie')!
    assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/); assert.match(cookie, /Secure/)
    assert.ok(!cookie.includes('test-only-password')); assert.deepEqual(login.json, { signedIn: true })
    const headers = { cookie: cookie.split(';')[0] }
    const session = await f.request('/api/session', undefined, 'GET', undefined, headers)
    assert.equal(session.json.revisions[0].role, 'project_manager'); assert.equal(session.json.revisions[0].pageCount, 2)
    assert.equal(session.response.headers.get('cache-control'), 'no-store')
    const url = '/api/tickets/' + ticketId
    assert.equal((await f.request(url, undefined, 'PATCH', { status: 'in_progress' }, headers)).response.status, 403)
    assert.equal((await f.request(url, undefined, 'PATCH', { status: 'in_progress' }, { ...headers, origin })).response.status, 200)
    await f.request('/api/session', undefined, 'DELETE', undefined, { ...headers, origin })
    assert.equal((await f.request('/api/session', undefined, 'GET', undefined, headers)).response.status, 401)
  } finally { await f.close() }
})
test('cross-origin logins are denied and failed sign-ins are throttled', async () => {
  const f = await setup()
  try {
    assert.equal((await f.request('/api/session', undefined, 'POST', { email: 'x', password: 'x' }, { origin: 'https://other.example' })).response.status, 403)
    for (let i = 0; i < 10; i++) assert.equal((await f.request('/api/session', undefined, 'POST', { email: 'x', password: 'x' }, { origin })).response.status, 401)
    assert.equal((await f.request('/api/session', undefined, 'POST', { email: 'x', password: 'x' }, { origin })).response.status, 429)
  } finally { await f.close() }
})
test('only the three observed database role names map to account roles', () => {
  assert.equal(roleFromName('Contractor'), 'contractor')
  assert.equal(roleFromName('Project Manager'), 'project_manager')
  assert.equal(roleFromName('Admin'), 'admin')
  for (const name of ['member', 'viewer', 'Owner', null, ['Admin']]) assert.equal(roleFromName(name), null)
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
test('only admins can list and remove other plan members', async () => {
  const f = await setup()
  try {
    const path = '/api/revisions/' + revision + '/members'
    // Check both read and mutation endpoints. Denied calls must not write.
    for (const [role, expected] of [
      ['manager', 403], ['contractor', 403], ['outsider', 403],
      ['expired', 401], [undefined, 401],
    ] as const) {
      assert.equal((await f.request(path, role)).response.status, expected, `list blocked for ${role}`)
      assert.equal((await f.request(path + '/' + otherTicketId, role, 'DELETE')).response.status, expected, `delete blocked for ${role}`)
    }
    assert.equal((await f.request('/api/revisions/' + otherRevision + '/members', 'admin')).response.status, 403)
    assert.equal(f.writes(), 0, 'denied member requests must not reach the database write operation')
    assert.equal((await f.request(path, 'admin')).response.status, 200)
    assert.equal((await f.request(path + '/' + userId, 'admin', 'DELETE')).response.status, 409)
    assert.equal((await f.request(path + '/' + otherTicketId, 'admin', 'DELETE')).response.status, 404)
    assert.equal(f.writes(), 0)
  } finally { await f.close() }
})
