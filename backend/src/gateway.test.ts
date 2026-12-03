import test from 'node:test'
import assert from 'node:assert/strict'
import { ApiError } from './contracts.js'
import { supabaseGateway } from './gateway.js'
import { mockSupabase, rows } from './testing/mockSupabase.js'

const revision = '11111111-1111-4111-8111-111111111111'
const id = '33333333-3333-4333-8333-333333333333'
const author = '44444444-4444-4444-8444-444444444444'
const project = '66666666-6666-4666-8666-666666666666'
const drawing = '77777777-7777-4777-8777-777777777777'

test('authenticate uses current profile and memberships, never user metadata', async () => {
  let roleName = 'Contractor', active = true, member = true
  const mock = await mockSupabase(call => {
    if (call.path === '/auth/v1/user') return { body: { id: author, email: 'c@example.test', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { role: 'Admin' } } }
    if (call.path === '/rest/v1/users') { assert.equal(call.query.get('user_id'), 'eq.' + author); return rows(call, [{ user_id: author, display_name: 'Cam', is_active: active, role: { name: roleName } }]) }
    if (call.path === '/rest/v1/project_memberships') return rows(call, member ? [{ project: { project_id: project, name: 'Harbor House', timezone: 'America/New_York', archived_at: null } }] : [])
    return undefined
  })
  try {
    const actor = await supabaseGateway.authenticate('fixture-token')
    assert.equal(actor.role, 'contractor'); assert.deepEqual(Object.keys(actor.projects), [project]); assert.equal(actor.projects[project].archived, false)
    for (const [name, status] of [['Pending', 'pending'], ['Denied', 'denied'], ['Owner', 'unprovisioned'], ['Admin', 'active']] as const) {
      roleName = name
      assert.equal((await supabaseGateway.me('fixture-token')).status, status)
      if (status !== 'active') await assert.rejects(supabaseGateway.authenticate('fixture-token'), error => error instanceof ApiError && error.status === 403)
    }
    member = false
    assert.deepEqual(Object.keys((await supabaseGateway.authenticate('fixture-token')).projects), [])
    active = false
    assert.equal((await supabaseGateway.me('fixture-token')).status, 'inactive')
    assert.ok(mock.calls.every(call => call.authorization === 'Bearer fixture-token'))
  } finally { await mock.close() }
})

test('ticket reads/writes map the observed schema, status enum and stale writes', async () => {
  let stale = false, denied = false
  let ticket: Record<string, unknown> = { ticket_id: id, revision_id: revision, page_no: 1, x_norm: '0.200000', y_norm: '0.400000', title: 'Door', description: 'Hinge', status: 'Open', creator_id: author, assignee_id: author, due_date: null,
    assignee: { display_name: 'Cam' }, revision: { drawing: { drawing_id: drawing, project_id: project, title: 'Level 01', sheet_number: 'A-101' } }, comments: [] }
  const mock = await mockSupabase(call => {
    if (call.path === '/rest/v1/tickets') {
      if (denied) return { status: 403, body: { code: '42501', message: 'private database detail' } }
      if (call.method === 'POST') { ticket = { ...ticket, ...(call.body as object) }; return rows(call, [ticket]) }
      if (call.method === 'PATCH') {
        assert.equal(call.query.get('status'), 'eq.Open')
        if (stale) return rows(call, [])
        ticket = { ...ticket, ...(call.body as object) }; return rows(call, [ticket])
      }
      return rows(call, [ticket])
    }
    if (call.path === '/rest/v1/comments') return rows(call, [{ ...(call.body as object), comment_id: '55555555-5555-4555-8555-555555555555', author: { display_name: 'Test participant' } }])
    if (call.path === '/rest/v1/drawing_revisions') return rows(call, [{ revision_id: revision, drawing_id: drawing, revision_no: 1, page_count: 2, mime_type: 'application/pdf', storage_key: 'x', size_bytes: 10, drawing: { project_id: project } }])
    return undefined
  })
  try {
    const found = await supabaseGateway.revision('t', revision)
    assert.equal(found?.projectId, project); assert.equal(found?.pageCount, 2)
    const list = await supabaseGateway.list('t', revision, author)
    assert.equal(list[0].x_norm, 0.2); assert.equal(list[0].status, 'open'); assert.equal(list[0].project_id, project); assert.equal(list[0].sheet_number, 'A-101')
    assert.equal(mock.calls.at(-1)!.query.get('assignee_id'), 'eq.' + author)
    const created = await supabaseGateway.create('t', { revision_id: revision, page_no: 1, x_norm: 0.2, y_norm: 0.4, title: 'Door', description: 'Hinge', assignee_id: null, due_date: null }, author)
    assert.equal(created.creator_id, author); assert.equal((mock.calls.at(-1)!.body as { status: string }).status, 'Open')
    const updated = await supabaseGateway.update('t', created, { status: 'in_progress' })
    assert.equal(updated.status, 'in_progress'); assert.equal((mock.calls.at(-1)!.body as { status: string }).status, 'In Progress')
    const comment = await supabaseGateway.comment('t', created, 'Done', author, 'project_manager')
    assert.equal(comment.text, 'Done'); assert.equal(comment.author_label, 'Test participant')
    stale = true
    await assert.rejects(supabaseGateway.update('t', created, { status: 'in_progress' }), error => error instanceof ApiError && error.status === 409)
    denied = true
    await assert.rejects(supabaseGateway.list('t', revision), error => error instanceof ApiError && error.status === 403 && !error.message.includes('private'))
  } finally { await mock.close() }
})

test('secret keys and unready storage are refused before any request', async () => {
  const mock = await mockSupabase(() => undefined)
  try {
    process.env.TICKET_AUTHORIZATION_READY = 'false'
    await assert.rejects(supabaseGateway.listProjects('t'), error => error instanceof ApiError && error.status === 503)
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_secret_never_use'
    await assert.rejects(supabaseGateway.me('t'), error => error instanceof ApiError && error.status === 503)
    assert.equal(mock.calls.length, 0)
  } finally { await mock.close() }
})

test('sign-up sends only the display name as metadata and reports email confirmation', async () => {
  let reply: { status: number; body: unknown } = { status: 200, body: {} }
  const user = { id: author, aud: 'authenticated', role: 'authenticated', email: 'new@example.test' }
  const mock = await mockSupabase(call => { assert.equal(call.path, '/auth/v1/signup'); return reply })
  try {
    reply = { status: 200, body: user }
    assert.deepEqual(await supabaseGateway.signUp('new@example.test', 'long-enough-pw', 'Pat Lee', 'https://app.example/signin'), { confirmationRequired: true })
    assert.deepEqual((mock.calls[0].body as { data: unknown }).data, { display_name: 'Pat Lee' })
    assert.equal(mock.calls[0].query.get('redirect_to'), 'https://app.example/signin')
    reply = { status: 200, body: { access_token: 'session-token', token_type: 'bearer', expires_in: 3600, expires_at: 9999999999, refresh_token: 'r', user } }
    assert.deepEqual(await supabaseGateway.signUp('new@example.test', 'long-enough-pw', 'Pat Lee', 'https://app.example/signin'), { confirmationRequired: false, session: { token: 'session-token', expiresAt: 9999999999000 } })
    for (const [status, code, expected] of [[422, 'user_already_exists', 409], [422, 'weak_password', 400], [422, 'signup_disabled', 403], [429, 'over_request_rate_limit', 429], [500, 'unexpected_failure', 503]] as const) {
      reply = { status, body: { code, error_code: code, msg: 'private auth detail' } }
      await assert.rejects(supabaseGateway.signUp('new@example.test', 'long-enough-pw', 'Pat Lee', 'https://app.example/signin'), error => error instanceof ApiError && error.status === expected && !error.message.includes('private'))
    }
  } finally { await mock.close() }
})

test('password reset requests hide unknown emails; setPassword maps Auth errors', async () => {
  let reply: { status: number; body: unknown } = { status: 200, body: {} }
  const mock = await mockSupabase(() => reply)
  try {
    await supabaseGateway.requestPasswordReset('a@b.co', 'http://app/reset-password')
    assert.equal(mock.calls[0].path, '/auth/v1/recover'); assert.equal(mock.calls[0].query.get('redirect_to'), 'http://app/reset-password')
    reply = { status: 400, body: { error_code: 'user_not_found' } }
    await supabaseGateway.requestPasswordReset('nobody@b.co', 'http://app/reset-password')
    reply = { status: 200, body: { id: author } }
    await supabaseGateway.setPassword('recovery-token', 'new-password-1')
    const call = mock.calls.at(-1)!
    assert.equal(call.method, 'PUT'); assert.equal(call.path, '/auth/v1/user'); assert.equal(call.authorization, 'Bearer recovery-token'); assert.deepEqual(call.body, { password: 'new-password-1' })
    for (const [status, code, expected] of [[401, 'bad_jwt', 401], [422, 'same_password', 400], [422, 'weak_password', 400], [400, 'reauthentication_needed', 401], [429, 'rate', 429], [500, 'x', 503]] as const) {
      reply = { status, body: { error_code: code } }
      await assert.rejects(supabaseGateway.setPassword('t', 'new-password-1'), error => error instanceof ApiError && error.status === expected, code)
    }
  } finally { await mock.close() }
})

test('display name updates only the caller row and fail closed when RLS hides it', async () => {
  let visible = true
  const mock = await mockSupabase(call => {
    if (call.path === '/rest/v1/users' && call.method === 'PATCH') { assert.deepEqual(call.body, { display_name: 'New' }); assert.equal(call.query.get('user_id'), 'eq.' + author); return rows(call, visible ? [{ user_id: author }] : []) }
    return undefined
  })
  try {
    await supabaseGateway.updateDisplayName('t', author, 'New')
    visible = false
    await assert.rejects(supabaseGateway.updateDisplayName('t', author, 'New'), error => error instanceof ApiError && error.status === 403)
  } finally { await mock.close() }
})
