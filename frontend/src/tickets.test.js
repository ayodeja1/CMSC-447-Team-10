import test from 'node:test'
import assert from 'node:assert/strict'
import { initialTickets, ticketReducer, ticketsForPage } from './tickets.js'

const draft = { type: 'add', role: 'member', title: '  Repair door  ', description: '  Hinge is loose  ', page: 1, position: { x: 0.25, y: 0.75 } }

test('ticket creation preserves the drawing position and trims text', () => {
  const state = ticketReducer(initialTickets, draft)
  assert.deepEqual(state.items[0], { id: 1, title: 'Repair door', description: 'Hinge is loose', status: 'open', comments: [], page: 1, position: { x: 0.25, y: 0.75 } })
  assert.equal(state.nextId, 2)
  assert.equal(initialTickets.items.length, 0)
})

test('tickets have unique document-wide IDs and remain on their page', () => {
  let state = ticketReducer(initialTickets, draft)
  state = ticketReducer(state, { ...draft, page: 2 })
  assert.deepEqual(ticketsForPage(state.items, 1).map(ticket => ticket.id), [1])
  assert.deepEqual(ticketsForPage(state.items, 2).map(ticket => ticket.id), [2])
  assert.deepEqual(ticketsForPage(state.items, 3), [])
})

test('invalid titles, pages and coordinates do not create tickets', () => {
  for (const invalid of [{ title: ' ' }, { page: 0 }, { page: 1.5 }, { position: null }, { position: { x: -0.1, y: 0 } }, { position: { x: 1, y: 1.1 } }, { position: { x: NaN, y: 0 } }]) {
    assert.equal(ticketReducer(initialTickets, { ...draft, ...invalid }), initialTickets)
  }
})

test('positions are copied and switching files clears the document', () => {
  const position = { x: 0, y: 1 }
  const state = ticketReducer(initialTickets, { ...draft, position, description: '' })
  position.x = 0.5
  assert.equal(state.items[0].position.x, 0)
  assert.equal(state.items[0].description, '')
  assert.deepEqual(ticketReducer(state, { type: 'reset' }), initialTickets)
})
