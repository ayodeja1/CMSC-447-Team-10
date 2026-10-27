import test from 'node:test'
import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import { createApp } from './app.js'
import { actorFromUser } from './gateway.js'
import { Sessions, sessionId } from './sessions.js'
import { ApiError, type Actor, type Gateway, type Ticket, type TicketPatch } from './contracts.js'
import type { TicketRole } from '../../shared/ticketPolicy.mjs'

const revision = '11111111-1111-4111-8111-111111111111'
const otherRevision = '22222222-2222-4222-8222-222222222222'
const ticketId = '33333333-3333-4333-8333-333333333333'
const userId = '44444444-4444-4444-8444-444444444444'
const origin = 'http://127.0.0.1:5173'
function fixture() {
  let ticket: Ticket = { id: ticketId, revision_id: revision, page_no: 1, x_norm: 0.2, y_norm: 0.5, title: 'Repair door', description: '', status: 'open', creator_id: userId, comments: [] }
  let writes = 0
  let memberRole: TicketRole | null = 'member'
  let raced = false
  const actor = (role: TicketRole | null): Actor => ({ id: userId, roles: role ? { [revision]: role } : {}, labels: { [revision]: 'Ground floor' } })
  const gateway: Gateway = {
    async signIn(email, password) {
      if (email !== 'member@example.test' || password !== 'test-only-password') throw new ApiError(401, 'Email or password is incorrect')
      return { token: 'member', expiresAt: Date.now() + 60000 }
    },
    async authenticate(token) {
      if (token === 'member') return actor(memberRole)
      if (token === 'viewer') return actor('viewer')
      if (token === 'admin') return actor('admin')
      if (token === 'outsider') return actor(null)
      throw new ApiError(401, 'Session expired')
    },
    async list(_token, id) { return id === revision ? [structuredClone(ticket)] : [] },
    async find(_token, id) { return id === ticketId ? structuredClone(ticket) : null },
    async create(_token, input, author) {
      writes++; ticket = { ...ticket, ...input, creator_id: author }
      return structuredClone(ticket)
    },
    async update(_token, previous, patch: TicketPatch) {
      if (raced) { ticket.status = 'closed'; throw new ApiError(409, 'Ticket changed') }
      assert.equal(previous.status, ticket.status)
      writes++; ticket = { ...ticket, ...patch }; return structuredClone(ticket)
    },
    async comment(_token, _ticket, text, author, role) {
      writes++
      const comment = { id: '55555555-5555-4555-8555-555555555555', text, author_id: author, author_role: role }
      ticket.comments.push(comment); return comment
    },
  }
  return { gateway, writes: () => writes, ticket: () => ticket, revoke: () => { memberRole = null }, race: () => { raced = true } }
}
async function setup() {
  const f = fixture()
  const app = createApp(f.gateway, { origin, secureCookies: true })
  const server: Server = await new Promise(resolve => { const listening = app.listen(0, '127.0.0.1', () => resolve(listening)) })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port
  const request = async (path: string, role?: string, method = 'GET', data?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(base + path, {
      method, headers: { ...(role ? { authorization: 'Bearer ' + role } : {}), ...(data !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      body: data !== undefined ? JSON.stringify(data) : undefined,
    })
    const json = await response.json()
    return { response, json }
  }
  return { ...f, request, close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())) }
}
test('unauthenticated, invalid-session and cross-drawing requests do not write', async () => {
  const f = await setup()
  try {
    for (const [role, expected] of [[undefined, 401], ['expired', 401], ['outsider', 403]] as const) {
      const { response } = await f.request('/api/tickets/' + ticketId, role, 'PATCH', { status: 'closed' })
      assert.equal(response.status, expected)
    }
    assert.equal((await f.request('/api/revisions/' + otherRevision + '/tickets', 'admin')).response.status, 403)
    assert.equal(f.writes(), 0)
  } finally { await f.close() }
})
test('viewer reads but cannot create, edit, comment or change status', async () => {
  const f = await setup()
  try {
    assert.equal((await f.request('/api/tickets/' + ticketId, 'viewer')).response.status, 200)
    for (const [path, method, data] of [
      ['/api/tickets', 'POST', { revision_id: revision, page_no: 1, x_norm: 0, y_norm: 1, title: 'New', description: '' }],
      ['/api/tickets/' + ticketId, 'PATCH', { title: 'Changed' }],
      ['/api/tickets/' + ticketId, 'PATCH', { status: 'in_progress' }],
      ['/api/tickets/' + ticketId + '/comments', 'POST', { text: 'Changed' }],
    ] as const) assert.equal((await f.request(path, 'viewer', method, data)).response.status, 403)
    assert.equal(f.writes(), 0)
  } finally { await f.close() }
})
test('member progress/comment work; admin alone edits, closes and reopens', async () => {
  const f = await setup()
  try {
    const url = '/api/tickets/' + ticketId
    assert.equal((await f.request(url, 'member', 'PATCH', { status: 'in_progress' })).response.status, 200)
    const comment = await f.request(url + '/comments', 'member', 'POST', { text: '  Started  ' })
    assert.equal(comment.response.status, 201)
    assert.equal(comment.json.comment.text, 'Started')
    assert.equal(comment.json.comment.author_id, userId)
    assert.equal(comment.json.comment.author_role, 'member')
    assert.equal((await f.request(url, 'member', 'PATCH', { title: 'Changed' })).response.status, 403)
    assert.equal((await f.request(url, 'member', 'PATCH', { status: 'closed' })).response.status, 403)
    assert.equal((await f.request(url, 'admin', 'PATCH', { title: '  Inspect door  ', description: '  Ready  ', status: 'closed' })).response.status, 200)
    assert.equal(f.ticket().title, 'Inspect door')
    assert.equal(f.ticket().page_no, 1); assert.equal(f.ticket().x_norm, 0.2)
    assert.equal((await f.request(url, 'member', 'PATCH', { status: 'open' })).response.status, 403)
    assert.equal((await f.request(url, 'admin', 'PATCH', { status: 'open' })).response.status, 200)
  } finally { await f.close() }
})
test('client roles, forged authors, immutable IDs and invalid fields are rejected', async () => {
  const f = await setup()
  try {
    const url = '/api/tickets/' + ticketId
    for (const data of [{ role: 'admin', status: 'closed' }, { creator_id: userId }, { revision_id: otherRevision }, { x_norm: 0.8 }, {}, { title: ' ' }, { title: null }, { description: null }, { title: 'x'.repeat(151) }, { description: 'x'.repeat(2001) }]) {
      assert.equal((await f.request(url, 'admin', 'PATCH', data)).response.status, 400)
    }
    for (const data of [{ text: 'Hi', author_id: 'forged' }, { text: ' ' }, { text: 'x'.repeat(2001) }]) {
      assert.equal((await f.request(url + '/comments', 'member', 'POST', data)).response.status, 400)
    }
    assert.equal((await f.request(url, 'admin', 'PATCH', { status: 'invented' })).response.status, 403)
    assert.equal(f.writes(), 0)
  } finally { await f.close() }
})
test('authenticated creation uses server identity and agreed optional-description limits', async () => {
  const f = await setup()
  try {
    const input = { revision_id: revision, page_no: 2, x_norm: 0, y_norm: 1, title: 'x'.repeat(150) }
    const result = await f.request('/api/tickets', 'member', 'POST', input)
    assert.equal(result.response.status, 201)
    assert.equal(result.json.ticket.creator_id, userId)
    assert.equal(result.json.ticket.description, '')
    for (const extra of [{ page_no: 0 }, { x_norm: 1.1 }, { title: null }, { title: 'x'.repeat(151) }, { description: null }, { role: 'admin' }]) {
      const response = await f.request('/api/tickets', 'member', 'POST', { ...input, ...extra })
      assert.equal(response.response.status, 400)
    }
  } finally { await f.close() }
})
test('session roles are checked afresh and stale updates cannot reopen a closed ticket', async () => {
  const f = await setup()
  try {
    const url = '/api/tickets/' + ticketId
    assert.equal((await f.request(url, 'member')).response.status, 200)
    f.revoke()
    assert.equal((await f.request(url, 'member', 'PATCH', { status: 'in_progress' })).response.status, 403)
    f.race()
    assert.equal((await f.request(url, 'admin', 'PATCH', { status: 'open' })).response.status, 409)
    assert.equal(f.ticket().status, 'closed')
    assert.equal(f.writes(), 0)
  } finally { await f.close() }
})
test('login stores an opaque protected cookie, rejects cross-origin mutations and revokes logout', async () => {
  const f = await setup()
  try {
    const login = await f.request('/api/session', undefined, 'POST', { email: 'member@example.test', password: 'test-only-password' }, { origin })
    assert.equal(login.response.status, 200)
    const cookie = login.response.headers.get('set-cookie')!
    assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/); assert.match(cookie, /Secure/)
    assert.ok(!cookie.includes('test-only-password')); assert.ok(!cookie.includes('member;'))
    assert.deepEqual(login.json, { signedIn: true })
    const headers = { cookie: cookie.split(';')[0] }
    const session = await f.request('/api/session', undefined, 'GET', undefined, headers)
    assert.equal(session.json.revisions[0].role, 'member')
    assert.equal(session.response.headers.get('cache-control'), 'no-store')
    assert.equal((await f.request('/api/tickets/' + ticketId, undefined, 'PATCH', { status: 'in_progress' }, headers)).response.status, 403)
    assert.equal((await f.request('/api/tickets/' + ticketId, undefined, 'PATCH', { status: 'in_progress' }, { ...headers, origin })).response.status, 200)
    assert.equal((await f.request('/api/session', undefined, 'DELETE', undefined, { ...headers, origin })).response.status, 200)
    assert.equal((await f.request('/api/session', undefined, 'GET', undefined, headers)).response.status, 401)
  } finally { await f.close() }
})
test('login rejects another origin and throttles failed sign-ins', async () => {
  const f = await setup()
  try {
    assert.equal((await f.request('/api/session', undefined, 'POST', { email: 'x', password: 'x' }, { origin: 'https://other.example' })).response.status, 403)
    for (let i = 0; i < 10; i++) assert.equal((await f.request('/api/session', undefined, 'POST', { email: 'x', password: 'x' }, { origin })).response.status, 401)
    assert.equal((await f.request('/api/session', undefined, 'POST', { email: 'x', password: 'x' }, { origin })).response.status, 429)
  } finally { await f.close() }
})
test('roles come only from fresh admin-owned revision metadata, never user metadata', () => {
  const user = { id: userId, app_metadata: { revision_roles: { [revision]: 'viewer', [otherRevision]: ['admin'], '66666666-6666-4666-8666-666666666666': 'owner', '__proto__': 'admin' }, revision_labels: { [revision]: 'Ground floor' } }, user_metadata: { role: 'admin' } }
  const actor = actorFromUser(user)
  assert.deepEqual(Object.entries(actor.roles), [[revision, 'viewer']])
  assert.equal(actor.labels[revision], 'Ground floor')
  assert.deepEqual(Object.keys(actorFromUser({ id: userId, app_metadata: {} }).roles), [])
})
test('expired and duplicate session cookies fail closed', () => {
  let now = 1000
  const sessions = new Sessions(() => now)
  const session = sessions.create('not-a-real-token', 2000)
  assert.equal(sessions.get(session.id), 'not-a-real-token')
  assert.equal(sessionId('sitesync_session=' + session.id), session.id)
  assert.equal(sessionId('sitesync_session=' + session.id + '; sitesync_session=' + session.id), undefined)
  now = 2000
  assert.equal(sessions.get(session.id), null)
  assert.throws(() => sessions.create('expired', now), ApiError)
})
