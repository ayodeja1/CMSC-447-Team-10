import test from 'node:test'
import assert from 'node:assert/strict'
import { canTicketAction, allowedTicketStatuses } from './ticketPermissions.js'
import { initialTickets, ticketReducer } from './tickets.js'

const add = { type: 'add', role: 'member', title: 'Repair door', description: '', page: 1, position: { x: 0.3, y: 0.5 } }
const created = () => ticketReducer(initialTickets, add)

test('viewers and unknown roles cannot mutate tickets, including direct reducer actions', () => {
  const state = created()
  for (const role of ['viewer', 'unknown', undefined, '__proto__', 'constructor']) {
    for (const action of [
      add,
      { type: 'edit', id: 1, title: 'Changed', description: '' },
      { type: 'status', id: 1, status: 'closed' },
      { type: 'comment', id: 1, text: 'Changed' },
    ]) {
      assert.equal(ticketReducer(state, { ...action, role }), state)
    }
    assert.deepEqual(allowedTicketStatuses(role, 'open'), [])
  }
})

test('members can create, comment and update progress, but cannot edit or close', () => {
  const state = created()
  const commented = ticketReducer(state, { type: 'comment', role: 'member', id: 1, text: '  Repair started  ' })
  assert.deepEqual(commented.items[0].comments, [{ id: 1, role: 'member', text: 'Repair started' }])
  const progress = ticketReducer(commented, { type: 'status', role: 'member', id: 1, status: 'in_progress' })
  const ready = ticketReducer(progress, { type: 'status', role: 'member', id: 1, status: 'ready_for_review' })
  assert.equal(ready.items[0].status, 'ready_for_review')
  assert.equal(ticketReducer(ready, { type: 'status', role: 'member', id: 1, status: 'closed' }), ready)
  assert.equal(ticketReducer(state, { type: 'edit', role: 'member', id: 1, title: 'Changed', description: '' }), state)
  assert.equal(state.items[0].comments.length, 0)
  assert.equal(state.items[0].status, 'open')
})

test('admins edit, close and reopen without changing pin position, ID or page', () => {
  let state = created()
  const original = state.items[0]
  state = ticketReducer(state, { type: 'edit', role: 'admin', id: 1, title: '  Inspect door  ', description: '  Hinge fixed  ' })
  assert.equal(state.items[0].title, 'Inspect door')
  assert.equal(state.items[0].description, 'Hinge fixed')
  assert.deepEqual(state.items[0].position, original.position)
  assert.equal(state.items[0].page, original.page)
  state = ticketReducer(state, { type: 'status', role: 'admin', id: 1, status: 'closed' })
  assert.equal(state.items[0].status, 'closed')
  assert.equal(ticketReducer(state, { type: 'status', role: 'member', id: 1, status: 'open' }), state)
  state = ticketReducer(state, { type: 'status', role: 'admin', id: 1, status: 'open' })
  assert.equal(state.items[0].status, 'open')
})

test('invalid input and unknown tickets cannot change existing data', () => {
  const state = created()
  for (const action of [
    { type: 'edit', id: 1, title: ' ', description: '' },
    { type: 'edit', id: 1, title: null, description: '' },
    { type: 'edit', id: 1, title: 'x'.repeat(151), description: '' },
    { type: 'edit', id: 1, title: 'Valid', description: 'x'.repeat(2001) },
    { type: 'comment', id: 1, text: ' ' },
    { type: 'comment', id: 1, text: null },
    { type: 'comment', id: 1, text: 'x'.repeat(2001) },
    { type: 'status', id: 1, status: 'invalid' },
    { type: 'status', id: 1, status: '__proto__' },
    { type: 'status', id: 1, status: 'open' },
    { type: 'comment', id: 99, text: 'Missing' },
    { ...add, title: undefined },
  ]) assert.equal(ticketReducer(state, { ...action, role: 'admin' }), state)
})

test('updates and comments remain isolated to the target ticket across pages', () => {
  let state = ticketReducer(created(), { ...add, page: 2 })
  const untouched = state.items[0]
  state = ticketReducer(state, { type: 'status', role: 'member', id: 2, status: 'in_progress' })
  state = ticketReducer(state, { type: 'comment', role: 'member', id: 2, text: 'First' })
  state = ticketReducer(state, { type: 'comment', role: 'admin', id: 2, text: 'Second' })
  assert.equal(state.items[0], untouched)
  assert.equal(state.items[1].status, 'in_progress')
  assert.deepEqual(state.items[1].comments.map(comment => comment.id), [1, 2])
  assert.equal(state.nextId, 3)
  assert.equal(ticketReducer(state, { type: 'reset' }), initialTickets)
})

test('permission policy limits admin closure and denies undefined actions', () => {
  assert.equal(canTicketAction('admin', 'edit'), true)
  assert.equal(canTicketAction('member', 'edit'), false)
  assert.equal(canTicketAction('viewer', 'comment'), false)
  assert.equal(canTicketAction('admin', 'delete'), false)
  assert.deepEqual(allowedTicketStatuses('member', 'closed'), [])
  assert.deepEqual(allowedTicketStatuses('admin', 'missing'), [])
})

test('observed Contractor and Project Manager roles have distinct ticket actions', () => {
  assert.equal(canTicketAction('contractor', 'add'), false)
  assert.equal(canTicketAction('contractor', 'edit'), false)
  assert.equal(canTicketAction('contractor', 'comment'), true)
  assert.equal(allowedTicketStatuses('contractor', 'open').includes('closed'), false)
  assert.deepEqual(allowedTicketStatuses('contractor', 'closed'), [])
  assert.equal(canTicketAction('project_manager', 'add'), true)
  assert.equal(canTicketAction('project_manager', 'edit'), true)
  assert.equal(allowedTicketStatuses('project_manager', 'open').includes('closed'), true)
})
