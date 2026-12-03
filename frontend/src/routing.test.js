import test from 'node:test'
import assert from 'node:assert/strict'
import { guardFor, homeFor, navItems, initials } from './routing.js'

const user = (role, status = 'active') => ({ id: 'u', role, status, displayName: 'Pat Lee' })

test('signed-out users go to sign-in and waiting users go to the pending page', () => {
  assert.equal(guardFor(null), '/signin')
  for (const status of ['pending', 'denied', 'inactive', 'unprovisioned']) assert.equal(guardFor(user(null, status)), '/pending')
  assert.equal(guardFor(user('contractor', 'unknown')), '/signin')
})

test('wrong roles get a forbidden result; allowed roles render', () => {
  assert.equal(guardFor(user('contractor'), ['admin']), 'forbidden')
  assert.equal(guardFor(user('project_manager'), ['admin']), 'forbidden')
  assert.equal(guardFor(user('admin'), ['admin']), null)
  assert.equal(guardFor(user('contractor')), null)
})

test('home depends on role', () => {
  assert.equal(homeFor(user('contractor')), '/my-tasks')
  assert.equal(homeFor(user('admin')), '/projects')
  assert.equal(homeFor(user(null, 'pending')), '/pending')
})

test('Admin link shows only for Admins; manager and contractor links follow roles', () => {
  const keys = role => navItems(user(role), 'p1').map(item => item.key)
  assert.ok(keys('admin').includes('admin')); assert.ok(keys('admin').includes('tickets'))
  assert.ok(!keys('project_manager').includes('admin'))
  assert.ok(!keys('contractor').includes('admin')); assert.ok(!keys('contractor').includes('tickets')); assert.ok(keys('contractor').includes('tasks'))
  assert.equal(navItems(user('admin'), 'p1').find(item => item.key === 'sheets').to, '/projects/p1/sheets')
  assert.equal(navItems(user('admin')).find(item => item.key === 'sheets').to, '/projects')
})

test('initials', () => {
  assert.equal(initials('Pat Lee'), 'PL'); assert.equal(initials('morgan'), 'MO'); assert.equal(initials(''), '?')
})
