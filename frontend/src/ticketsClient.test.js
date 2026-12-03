import test from 'node:test'
import assert from 'node:assert/strict'
import { byDueDate, exportPlanData, readTicket, readTickets, statusCounts, ticketFilter } from './ticketsClient.js'

const row = (id, extra = {}) => ({ id, revision_id: 'r', project_id: 'p', drawing_id: 's1', sheet_title: 'L1', sheet_number: 'A-101', page_no: 1, x_norm: '0.25', y_norm: 0.5,
  title: 'Door', description: 'Hinge', status: 'open', creator_id: 'm', assignee_id: null, assignee_label: null, due_date: null, comments: [], ...extra })

test('rows become view models with visible numbers separate from server ids', () => {
  const [first, second] = readTickets([row('a'), row('b', { assignee_id: 'c', assignee_label: 'Cam', due_date: '2026-11-30' })])
  assert.equal(first.number, 1); assert.equal(second.number, 2); assert.deepEqual(first.position, { x: 0.25, y: 0.5 })
  assert.equal(second.assigneeLabel, 'Cam'); assert.equal(readTicket(row('x'), 7).sheetId, 's1')
})

test('filters by status, contractor (including unassigned), sheet and overdue in the project time zone', () => {
  const now = new Date('2026-11-21T12:00:00Z')
  const tickets = readTickets([row('a', { status: 'open', assignee_id: 'c1', due_date: '2026-11-01' }), row('b', { status: 'closed', assignee_id: 'c1', due_date: '2026-11-01' }),
    row('c', { status: 'in_progress', drawing_id: 's2' }), row('d', { status: 'open', due_date: '2026-12-01' })])
  assert.deepEqual(ticketFilter(tickets, { status: 'open' }).map(ticket => ticket.id), ['a', 'd'])
  assert.deepEqual(ticketFilter(tickets, { contractor: 'c1' }).map(ticket => ticket.id), ['a', 'b'])
  assert.deepEqual(ticketFilter(tickets, { contractor: 'unassigned' }).map(ticket => ticket.id), ['c', 'd'])
  assert.deepEqual(ticketFilter(tickets, { sheet: 's2' }).map(ticket => ticket.id), ['c'])
  assert.deepEqual(ticketFilter(tickets, { overdue: true }, 'America/New_York', now).map(ticket => ticket.id), ['a'])
  assert.deepEqual(statusCounts(tickets), { open: 2, in_progress: 1, ready_for_review: 0, closed: 1 })
})

test('due-date sort puts the earliest first and undated tickets last', () => {
  const sorted = readTickets([row('a'), row('b', { due_date: '2026-12-01' }), row('c', { due_date: '2026-11-20' })]).sort(byDueDate)
  assert.deepEqual(sorted.map(ticket => ticket.id), ['c', 'b', 'a'])
})

test('plan data export contains tickets and markups only', () => {
  const data = exportPlanData({ drawingName: 'A-101', revisionId: 'r', pageCount: 2, tickets: readTickets([row('a', { comments: [{ id: 'c', text: 'Hi', author_label: 'Max', secret: 'x' }] })]),
    markups: [{ id: 'm', page: 1, layer: 'Default', points: [[0.1, 0.2]], authorId: 'u' }] }, new Date('2026-11-20T00:00:00Z'))
  assert.equal(data.ticketCount, 1); assert.equal(data.tickets[0].status, 'Open'); assert.deepEqual(data.tickets[0].comments, [{ id: 'c', text: 'Hi', author: 'Max' }])
  assert.deepEqual(data.markups, [{ id: 'm', page: 1, layer: 'Default', points: [[0.1, 0.2]] }]); assert.equal(data.exportedAt, '2026-11-20T00:00:00.000Z')
})
