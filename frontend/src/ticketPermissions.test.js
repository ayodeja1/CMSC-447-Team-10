import test from 'node:test'
import assert from 'node:assert/strict'
import { allowedTicketStatuses, canTicketAction, isOverdue, localDate } from './ticketPermissions.js'

test('unknown and waiting roles cannot act on tickets', () => {
  for (const role of ['viewer', 'unknown', undefined, null, '__proto__', 'constructor', 'pending', 'denied']) {
    for (const action of ['add', 'edit', 'comment', 'status']) assert.equal(canTicketAction(role, action), false, `${role} ${action}`)
    assert.deepEqual(allowedTicketStatuses(role, 'open'), [])
  }
})

test('Contractors comment and move progress but cannot create, edit, complete or reopen (BR-06)', () => {
  assert.equal(canTicketAction('contractor', 'comment'), true); assert.equal(canTicketAction('contractor', 'status'), true)
  assert.equal(canTicketAction('contractor', 'add'), false); assert.equal(canTicketAction('contractor', 'edit'), false)
  assert.deepEqual(allowedTicketStatuses('contractor', 'open'), ['open', 'in_progress', 'ready_for_review'])
  assert.deepEqual(allowedTicketStatuses('contractor', 'closed'), [])
})

test('Project Managers and Admins create, edit, complete and reopen', () => {
  for (const role of ['project_manager', 'admin']) {
    for (const action of ['add', 'edit', 'comment', 'status']) assert.equal(canTicketAction(role, action), true)
    assert.deepEqual(allowedTicketStatuses(role, 'closed'), ['open', 'in_progress', 'ready_for_review', 'closed'])
  }
  assert.deepEqual(allowedTicketStatuses('admin', 'invented'), [])
  assert.equal(canTicketAction('admin', 'delete'), false)
})

test('overdue uses the project time zone and ignores completed tickets (BR-08)', () => {
  // 03:30 UTC on Nov 21 is still Nov 20 in New York.
  const now = new Date('2026-11-21T03:30:00Z')
  assert.equal(localDate('America/New_York', now), '2026-11-20'); assert.equal(localDate('Asia/Tokyo', now), '2026-11-21')
  assert.equal(isOverdue({ status: 'open', due_date: '2026-11-20' }, 'America/New_York', now), false)
  assert.equal(isOverdue({ status: 'open', due_date: '2026-11-20' }, 'Asia/Tokyo', now), true)
  assert.equal(isOverdue({ status: 'closed', due_date: '2026-01-01' }, 'UTC', now), false)
  assert.equal(isOverdue({ status: 'open', due_date: null }, 'UTC', now), false)
  assert.equal(localDate('Not/AZone', now), '2026-11-20')
})
