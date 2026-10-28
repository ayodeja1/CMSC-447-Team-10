import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ticketRequest, readSession, readTicket, readTickets, readComment,
  requestContext, soleRevisionToLoad, formatTicketToSave, exportPlanData, TicketApiError,
} from './ticketApi.js'

const revision = '11111111-1111-4111-8111-111111111111'
const otherRevision = '22222222-2222-4222-8222-222222222222'
const id = '33333333-3333-4333-8333-333333333333'
const author = '44444444-4444-4444-8444-444444444444'
const row = { id, revision_id: revision, page_no: 2, x_norm: 0.3, y_norm: 0.5, title: 'Repair door', description: 'Door hinge', status: 'open', comments: [] }

test('requests use same-origin sessions and do not manufacture a client role', async () => {
  let sent
  const result = await ticketRequest('/tickets/' + id, { method: 'PATCH', body: { status: 'in_progress' } }, async (url, options) => {
    sent = { url, options }; return { ok: true, json: async () => ({ ticket: row }) }
  })
  assert.equal(sent.url, '/api/tickets/' + id)
  assert.equal(sent.options.credentials, 'same-origin')
  assert.deepEqual(JSON.parse(sent.options.body), { status: 'in_progress' })
  assert.ok(!('Authorization' in sent.options.headers))
  assert.deepEqual(result, { ticket: row })
})

test('unavailable, denied, and malformed APIs throw without a local-success fallback', async () => {
  await assert.rejects(ticketRequest('/session', {}, async () => { throw new Error('offline') }), TicketApiError)
  await assert.rejects(ticketRequest('/session', {}, async () => ({ ok: false, status: 403, json: async () => ({ error: 'Access revoked' }) })), error => error.status === 403)
  await assert.rejects(ticketRequest('/session', {}, async () => ({ ok: true, status: 200, json: async () => { throw new Error('HTML') } })), TicketApiError)
})

test('session normalization rejects unknown roles, duplicate drawings and malformed identities', () => {
  const session = readSession({ user: { id: author, extra: 'ignored' }, revisions: [{ id: revision, label: 'Ground floor', role: 'project_manager', pageCount: 2 }] })
  assert.deepEqual(session.user, { id: author })
  for (const data of [
    { user: { id: 'bad' }, revisions: [] },
    { user: { id: author }, revisions: [{ id: revision, label: 'X', role: 'owner' }] },
    { user: { id: author }, revisions: [{ id: revision, label: 'X', role: 'admin', pageCount: 2 }, { id: revision, label: 'Y', role: 'contractor', pageCount: 2 }] },
  ]) assert.throws(() => readSession(data), TicketApiError)
})

test('server ticket IDs remain separate from visible pin numbers and drawing scope', () => {
  const ticket = readTicket(row, revision, 7)
  assert.equal(ticket.id, id); assert.equal(ticket.number, 7); assert.equal(ticket.page, 2)
  assert.deepEqual(ticket.position, { x: 0.3, y: 0.5 })
  assert.throws(() => readTicket(row, otherRevision, 1), TicketApiError)
  for (const invalid of [{ status: 'invented' }, { page_no: 0 }, { x_norm: 1.2 }, { description: null }, { title: '' }, { comments: null }]) {
    assert.throws(() => readTicket({ ...row, ...invalid }, revision, 1), TicketApiError)
  }
  assert.throws(() => readTickets({ tickets: [row, row], role: 'project_manager', pageCount: 2 }, revision), TicketApiError)
})

test('comments require server identity and a valid role; duplicate comments are refused', () => {
  const comment = { id, author_id: author, author_role: 'member', text: 'Started' }
  assert.deepEqual(readComment(comment), { id, authorId: author, role: 'member', text: 'Started', authorLabel: 'Project participant' })
  assert.throws(() => readComment({ ...comment, author_role: 'owner' }), TicketApiError)
  assert.throws(() => readTicket({ ...row, comments: [comment, comment] }, revision, 1), TicketApiError)
})

test('late responses are invalidated on a drawing, account or mode switch', async () => {
  const context = requestContext()
  const old = context.capture()
  let release
  const pending = new Promise(resolve => { release = resolve })
  const result = pending.then(value => context.current(old) ? value : null)
  context.invalidate()
  release('stale ticket')
  assert.equal(await result, null)
  assert.equal(context.current(context.capture()), true)
})

test('a sole saved drawing auto-loads only when the local plan and account are ready', () => {
  const revisions = [{ id: revision }]
  const ready = { hasFile: true, user: { id: author }, revisionId: '', loading: false, busy: false, authBusy: false }
  assert.equal(soleRevisionToLoad(revisions, ready), revision)
  for (const blocked of [
    { hasFile: false }, { user: null }, { revisionId: revision },
    { loading: true }, { busy: true }, { authBusy: true },
  ]) assert.equal(soleRevisionToLoad(revisions, { ...ready, ...blocked }), '')
  assert.equal(soleRevisionToLoad([...revisions, { id: otherRevision }], ready), '')
})

test('formatTicketToSave formats and validates ticket data from plans for Supabase save', () => {
  const details = { title: '  Inspect column  ', description: '  Check rebar placement  ' }
  const position = { x: 0.4567891, y: 0.1234567 }
  const payload = formatTicketToSave(details, position, 2, revision)
  assert.deepEqual(payload, {
    revision_id: revision,
    page_no: 2,
    x_norm: 0.456789,
    y_norm: 0.123457,
    title: 'Inspect column',
    description: 'Check rebar placement',
  })

  // Rejects invalid inputs
  assert.throws(() => formatTicketToSave(details, position, 2, 'bad-id'), TicketApiError)
  assert.throws(() => formatTicketToSave(details, position, 0, revision), TicketApiError)
  assert.throws(() => formatTicketToSave(details, { x: -0.1, y: 0.5 }, 1, revision), TicketApiError)
  assert.throws(() => formatTicketToSave(details, { x: 0.5, y: 1.1 }, 1, revision), TicketApiError)
  assert.throws(() => formatTicketToSave({ title: '', description: 'Desc' }, position, 1, revision), TicketApiError)
  assert.throws(() => formatTicketToSave({ title: 'A'.repeat(121), description: 'Desc' }, position, 1, revision), TicketApiError)
  assert.throws(() => formatTicketToSave({ title: 'Title', description: '' }, position, 1, revision), TicketApiError)
  assert.throws(() => formatTicketToSave({ title: 'Title', description: 'D'.repeat(4001) }, position, 1, revision), TicketApiError)
})

test('exportPlanData serializes tickets and markups from plans for local save/export', () => {
  const tickets = [{
    id: id, number: 1, page: 2, position: { x: 0.3, y: 0.5 },
    title: 'Repair door', description: 'Door hinge', status: 'open',
    comments: [{ id: 'c1', text: 'Checked', authorLabel: 'Zakari' }],
  }]
  const markups = {
    2: {
      past: [],
      present: [{ points: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }] }],
      future: [],
    },
  }
  const result = exportPlanData({
    drawingName: 'FloorPlan-A101',
    revisionId: revision,
    pageCount: 3,
    tickets,
    markups,
  })
  assert.equal(result.drawing, 'FloorPlan-A101')
  assert.equal(result.revisionId, revision)
  assert.equal(result.pageCount, 3)
  assert.equal(result.ticketCount, 1)
  assert.equal(result.tickets.length, 1)
  assert.deepEqual(result.tickets[0].position, { x: 0.3, y: 0.5 })
  assert.equal(result.tickets[0].comments[0].author, 'Zakari')
  assert.equal(result.markups['2'].length, 1)
  assert.deepEqual(result.markups['2'][0].points, [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }])
})
