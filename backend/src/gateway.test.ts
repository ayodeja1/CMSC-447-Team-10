import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { ApiError, type Ticket } from './contracts.js'
import { supabaseGateway } from './gateway.js'

const revision = '11111111-1111-4111-8111-111111111111'
const id = '33333333-3333-4333-8333-333333333333'
const author = '44444444-4444-4444-8444-444444444444'

test('Supabase adapter forwards caller identity, rechecks roles, scopes writes and sanitizes errors', async () => {
  const previous = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY, ready: process.env.TICKET_AUTHORIZATION_READY }
  let role = 'member'
  let stale = false
  let denied = false
  let count = 0
  let ticket: Ticket = { id, revision_id: revision, page_no: 1, x_norm: 0.2, y_norm: 0.4, title: 'Door', description: '', status: 'open', creator_id: author, comments: [] }
  const calls: { path: string; method: string; authorization?: string; body: Record<string, unknown>; query: URLSearchParams }[] = []
  const server = createServer(async (req, res) => {
    count++
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(Buffer.from(chunk))
    const text = Buffer.concat(chunks).toString()
    const body = text ? JSON.parse(text) : {}
    calls.push({ path: url.pathname, method: req.method || '', authorization: req.headers.authorization, body, query: url.searchParams })
    res.setHeader('Content-Type', 'application/json')
    if (url.pathname === '/auth/v1/user') {
      res.end(JSON.stringify({ id: author, aud: 'authenticated', role: 'authenticated', app_metadata: { revision_roles: { [revision]: role } }, user_metadata: { role: 'admin' } }))
    } else if (url.pathname === '/rest/v1/tickets') {
      if (denied) { res.statusCode = 403; res.end(JSON.stringify({ code: '42501', message: 'private database detail' })); return }
      if (req.method === 'POST') { ticket = { ...ticket, ...body }; res.end(JSON.stringify(ticket)); return }
      if (req.method === 'PATCH') {
        assert.equal(url.searchParams.get('id'), 'eq.' + id)
        assert.equal(url.searchParams.get('revision_id'), 'eq.' + revision)
        assert.equal(url.searchParams.get('status'), 'eq.open')
        if (stale) { res.end('[]'); return }
        ticket = { ...ticket, ...body }; res.end(JSON.stringify([ticket])); return
      }
      res.end(JSON.stringify([ticket]))
    } else if (url.pathname === '/rest/v1/ticket_comments') {
      res.end(JSON.stringify({ ...body, id: '55555555-5555-4555-8555-555555555555' }))
    } else { res.statusCode = 404; res.end('{}') }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  process.env.SUPABASE_URL = 'http://127.0.0.1:' + address.port
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fixture_only'
  process.env.TICKET_AUTHORIZATION_READY = 'false'
  try {
    await assert.rejects(supabaseGateway.list('fixture-token', revision), error => error instanceof ApiError && error.status === 503)
    assert.equal(count, 0)
    process.env.TICKET_AUTHORIZATION_READY = 'true'
    const actor = await supabaseGateway.authenticate('fixture-token')
    assert.equal(actor.roles[revision], 'member')
    role = 'viewer'
    assert.equal((await supabaseGateway.authenticate('fixture-token')).roles[revision], 'viewer')
    const rows = await supabaseGateway.list('fixture-token', revision)
    assert.equal(rows[0].id, id)
    const listCall = calls.at(-1)!
    assert.equal(listCall.query.get('revision_id'), 'eq.' + revision)
    assert.ok(listCall.query.get('select')?.includes('comments:ticket_comments'))
    const created = await supabaseGateway.create('fixture-token', { revision_id: revision, page_no: 1, x_norm: 0.2, y_norm: 0.4, title: 'Door', description: '' }, author)
    assert.equal(created.creator_id, author)
    assert.equal(calls.at(-1)!.body.creator_id, author)
    const updated = await supabaseGateway.update('fixture-token', ticket, { status: 'in_progress' })
    assert.equal(updated.status, 'in_progress')
    const comment = await supabaseGateway.comment('fixture-token', ticket, 'Done', author, 'member')
    assert.equal(comment.author_id, author)
    assert.equal(calls.at(-1)!.body.ticket_id, id)
    stale = true
    ticket.status = 'open'
    await assert.rejects(supabaseGateway.update('fixture-token', ticket, { status: 'in_progress' }), error => error instanceof ApiError && error.status === 409)
    denied = true
    await assert.rejects(supabaseGateway.list('fixture-token', revision), error => error instanceof ApiError && error.status === 403 && !error.message.includes('private'))
    assert.ok(calls.every(call => call.authorization === 'Bearer fixture-token'))
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_secret_never_use'
    const before = count
    await assert.rejects(supabaseGateway.authenticate('fixture-token'), error => error instanceof ApiError && error.status === 503)
    assert.equal(count, before)
  } finally {
    for (const [key, value] of Object.entries({ SUPABASE_URL: previous.url, SUPABASE_PUBLISHABLE_KEY: previous.key, TICKET_AUTHORIZATION_READY: previous.ready })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value
    }
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})
