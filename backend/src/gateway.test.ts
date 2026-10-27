import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { ApiError } from './contracts.js'
import { supabaseGateway } from './gateway.js'

const revision = '11111111-1111-4111-8111-111111111111'
const id = '33333333-3333-4333-8333-333333333333'
const author = '44444444-4444-4444-8444-444444444444'
const project = '66666666-6666-4666-8666-666666666666'
const drawing = '77777777-7777-4777-8777-777777777777'

test('Supabase adapter matches observed schema, fresh memberships, assignment filters and status enums', async () => {
  const previous = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY, ready: process.env.TICKET_AUTHORIZATION_READY }
  let roleName = 'Contractor', active = true, member = true, stale = false, denied = false, count = 0
  let ticket = { ticket_id: id, revision_id: revision, page_no: 1, x_norm: '0.200000', y_norm: '0.400000', title: 'Door', description: 'Hinge', status: 'Open', creator_id: author, assignee_id: author, comments: [] }
  const calls: { path: string; authorization?: string; body: Record<string, unknown>; query: URLSearchParams }[] = []
  const server = createServer(async (req, res) => {
    count++
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(Buffer.from(chunk))
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
    calls.push({ path: url.pathname, authorization: req.headers.authorization, body, query: url.searchParams })
    res.setHeader('Content-Type', 'application/json')
    if (url.pathname === '/auth/v1/user') {
      // Client-editable metadata must not grant Admin access.
      res.end(JSON.stringify({ id: author, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { role: 'Admin' } }))
    } else if (url.pathname === '/rest/v1/users') {
      assert.equal(url.searchParams.get('user_id'), 'eq.' + author)
      res.end(JSON.stringify([{ user_id: author, is_active: active, role: { name: roleName } }]))
    } else if (url.pathname === '/rest/v1/project_memberships') {
      assert.equal(url.searchParams.get('user_id'), 'eq.' + author)
      res.end(JSON.stringify(member ? [{ project_id: project }] : []))
    } else if (url.pathname === '/rest/v1/drawings') {
      assert.ok(url.searchParams.get('project_id')?.includes(project))
      res.end(JSON.stringify([{ drawing_id: drawing, project_id: project, title: 'Ground floor' }]))
    } else if (url.pathname === '/rest/v1/drawing_revisions') {
      assert.ok(url.searchParams.get('drawing_id')?.includes(drawing))
      res.end(JSON.stringify([{ revision_id: revision, drawing_id: drawing, revision_no: 1, page_count: 2 }]))
    } else if (url.pathname === '/rest/v1/tickets') {
      if (denied) { res.statusCode = 403; res.end(JSON.stringify({ code: '42501', message: 'private database detail' })); return }
      if (req.method === 'POST') { ticket = { ...ticket, ...body }; res.end(JSON.stringify(ticket)); return }
      if (req.method === 'PATCH') {
        assert.equal(url.searchParams.get('ticket_id'), 'eq.' + id)
        assert.equal(url.searchParams.get('revision_id'), 'eq.' + revision)
        assert.equal(url.searchParams.get('status'), 'eq.Open')
        if (stale) { res.end('[]'); return }
        ticket = { ...ticket, ...body }; res.end(JSON.stringify([ticket])); return
      }
      res.end(JSON.stringify([ticket]))
    } else if (url.pathname === '/rest/v1/comments') {
      res.end(JSON.stringify({ ...body, comment_id: '55555555-5555-4555-8555-555555555555', author: { display_name: 'Test participant' } }))
    } else { res.statusCode = 404; res.end('{}') }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address(); assert.ok(address && typeof address !== 'string')
  process.env.SUPABASE_URL = 'http://127.0.0.1:' + address.port
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fixture_only'
  process.env.TICKET_AUTHORIZATION_READY = 'false'
  try {
    await assert.rejects(supabaseGateway.list('fixture-token', revision), error => error instanceof ApiError && error.status === 503)
    assert.equal(count, 0)
    process.env.TICKET_AUTHORIZATION_READY = 'true'
    assert.equal((await supabaseGateway.authenticate('fixture-token')).roles[revision], 'contractor')
    roleName = 'Project Manager'
    assert.equal((await supabaseGateway.authenticate('fixture-token')).roles[revision], 'project_manager')
    active = false
    await assert.rejects(supabaseGateway.authenticate('fixture-token'), error => error instanceof ApiError && error.status === 403)
    active = true; roleName = 'Admin'; member = false
    assert.deepEqual(Object.keys((await supabaseGateway.authenticate('fixture-token')).roles), [])
    member = true
    const rows = await supabaseGateway.list('fixture-token', revision, author)
    assert.equal(rows[0].id, id); assert.equal(rows[0].x_norm, 0.2); assert.equal(rows[0].status, 'open')
    assert.equal(calls.at(-1)!.query.get('assignee_id'), 'eq.' + author)
    assert.ok(calls.at(-1)!.query.get('select')?.includes('comments!comments_ticket_id_fkey'))
    const created = await supabaseGateway.create('fixture-token', { revision_id: revision, page_no: 1, x_norm: 0.2, y_norm: 0.4, title: 'Door', description: 'Hinge' }, author)
    assert.equal(created.creator_id, author); assert.equal(calls.at(-1)!.body.status, 'Open')
    const updated = await supabaseGateway.update('fixture-token', created, { status: 'in_progress' })
    assert.equal(updated.status, 'in_progress'); assert.equal(calls.at(-1)!.body.status, 'In Progress')
    const comment = await supabaseGateway.comment('fixture-token', created, 'Done', author, 'project_manager')
    assert.equal(comment.text, 'Done'); assert.equal(comment.author_label, 'Test participant')
    assert.deepEqual(calls.at(-1)!.body, { ticket_id: id, body: 'Done', author_id: author })
    stale = true
    await assert.rejects(supabaseGateway.update('fixture-token', created, { status: 'in_progress' }), error => error instanceof ApiError && error.status === 409)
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
