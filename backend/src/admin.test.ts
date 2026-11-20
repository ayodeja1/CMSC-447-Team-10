import test from 'node:test'
import assert from 'node:assert/strict'
import { harness, ids } from './testing/fake.js'

const adminOnly: [string, string, unknown?][] = [
  ['/api/admin/users', 'GET'], ['/api/admin/users/' + ids.pending + '/role', 'PATCH', { role: 'contractor' }],
  ['/api/admin/users/' + ids.peer, 'PATCH', { isActive: false }], ['/api/admin/projects', 'GET'],
  ['/api/admin/projects', 'POST', { name: 'New' }], ['/api/admin/projects/' + ids.project, 'PATCH', { archived: true }],
  ['/api/admin/projects/' + ids.project + '/members', 'GET'], ['/api/admin/projects/' + ids.project + '/members', 'POST', { userId: ids.outsider }],
  ['/api/admin/projects/' + ids.project + '/members/' + ids.peer, 'DELETE'], ['/api/admin/audit', 'GET'],
]

test('every admin endpoint denies Project Managers, Contractors, waiting and signed-out users', async () => {
  const f = await harness()
  try {
    for (const [path, method, data] of adminOnly) {
      for (const [as, expected] of [['manager', 403], ['contractor', 403], ['pending', 403], ['denied', 403], [undefined, 401]] as const) {
        assert.equal((await f.request(path, as, method, data)).response.status, expected, `${as} ${method} ${path}`)
      }
    }
    assert.equal(f.store.writes, 0); assert.equal(f.store.audit.length, 0)
  } finally { await f.close() }
})

test('Admins approve and deny pending users and change roles, but never their own', async () => {
  const f = await harness()
  try {
    const users = (await f.request('/api/admin/users', 'admin')).json.users
    assert.equal(users.find((user: { id: string }) => user.id === ids.pending).role, 'pending')
    assert.ok(users.every((user: { email: string }) => user.email.includes('@')))
    assert.equal((await f.request('/api/admin/users/' + ids.pending + '/role', 'admin', 'PATCH', { role: 'contractor' })).response.status, 200)
    assert.equal((await f.request('/api/me', 'pending')).json.user.status, 'active')
    assert.equal((await f.request('/api/admin/users/' + ids.peer + '/role', 'admin', 'PATCH', { role: 'denied' })).response.status, 200)
    assert.equal((await f.request('/api/projects', 'peer')).response.status, 403)
    assert.equal((await f.request('/api/admin/users/' + ids.admin + '/role', 'admin', 'PATCH', { role: 'contractor' })).response.status, 409)
    assert.equal((await f.request('/api/admin/users/' + ids.admin, 'admin', 'PATCH', { isActive: false })).response.status, 409)
    for (const data of [{ role: 'owner' }, { role: 'Admin' }, { role: 'admin', extra: 1 }, {}]) {
      assert.equal((await f.request('/api/admin/users/' + ids.manager + '/role', 'admin', 'PATCH', data)).response.status, 400, JSON.stringify(data))
    }
    assert.equal((await f.request('/api/admin/users/99999999-9999-4999-8999-999999999999/role', 'admin', 'PATCH', { role: 'admin' })).response.status, 404)
    assert.deepEqual(f.store.audit.map(entry => entry.action), ['ROLE_ASSIGNED', 'ROLE_ASSIGNED'])
  } finally { await f.close() }
})

test('Admins deactivate and reactivate users', async () => {
  const f = await harness()
  try {
    assert.equal((await f.request('/api/admin/users/' + ids.peer, 'admin', 'PATCH', { isActive: false })).response.status, 200)
    assert.equal((await f.request('/api/projects', 'peer')).response.status, 403)
    assert.equal((await f.request('/api/admin/users/' + ids.peer, 'admin', 'PATCH', { isActive: true })).response.status, 200)
    assert.equal((await f.request('/api/projects', 'peer')).response.status, 200)
    assert.equal((await f.request('/api/admin/users/' + ids.peer, 'admin', 'PATCH', { isActive: 'no' })).response.status, 400)
  } finally { await f.close() }
})

test('Admins create projects with valid names, time zones and managers, then archive and restore them', async () => {
  const f = await harness()
  try {
    const created = await f.request('/api/admin/projects', 'admin', 'POST', { name: '  Riverside  ', timezone: 'America/Chicago', managerId: ids.manager })
    assert.equal(created.response.status, 201); assert.equal(created.json.project.name, 'Riverside')
    assert.ok((await f.request('/api/projects', 'admin')).json.projects.some((project: { name: string }) => project.name === 'Riverside'))
    for (const data of [{ name: '' }, { name: 'x'.repeat(121) }, { name: 'Ok', timezone: 'Mars/Base' }, { name: 'Ok', managerId: ids.contractor }, { name: 'Ok', managerId: 'nope' }, { name: 'Ok', owner: ids.admin }]) {
      assert.equal((await f.request('/api/admin/projects', 'admin', 'POST', data)).response.status, 400, JSON.stringify(data))
    }
    assert.equal((await f.request('/api/admin/projects/' + ids.project, 'admin', 'PATCH', { archived: true })).response.status, 200)
    assert.equal((await f.request('/api/tickets/' + ids.ticket, 'manager', 'PATCH', { status: 'in_progress' })).response.status, 409)
    assert.equal((await f.request('/api/admin/projects/' + ids.project, 'admin', 'PATCH', { archived: false })).response.status, 200)
    assert.equal((await f.request('/api/admin/projects/99999999-9999-4999-8999-999999999999', 'admin', 'PATCH', { archived: true })).response.status, 404)
    assert.deepEqual(f.store.audit.map(entry => entry.action).reverse(), ['PROJECT_CREATED', 'PROJECT_ARCHIVED', 'PROJECT_RESTORED'])
  } finally { await f.close() }
})

test('Admins add approved users to active projects and remove members other than themselves', async () => {
  const f = await harness()
  try {
    const path = '/api/admin/projects/' + ids.project + '/members'
    assert.equal((await f.request(path, 'admin')).json.members.length, 4)
    assert.equal((await f.request(path, 'admin', 'POST', { userId: ids.outsider })).response.status, 201)
    assert.equal((await f.request('/api/revisions/' + ids.revision + '/tickets', 'outsider')).response.status, 200)
    assert.equal((await f.request(path, 'admin', 'POST', { userId: ids.outsider })).response.status, 409)
    assert.equal((await f.request(path, 'admin', 'POST', { userId: ids.pending })).response.status, 400)
    assert.equal((await f.request('/api/admin/projects/' + ids.archived + '/members', 'admin', 'POST', { userId: ids.peer })).response.status, 409)
    assert.equal((await f.request(path + '/' + ids.contractor, 'admin', 'DELETE')).response.status, 200)
    assert.equal((await f.request('/api/tickets/' + ids.ticket, 'contractor')).response.status, 404)
    assert.equal((await f.request(path + '/' + ids.admin, 'admin', 'DELETE')).response.status, 409)
    assert.equal((await f.request(path + '/' + ids.contractor, 'admin', 'DELETE')).response.status, 404)
  } finally { await f.close() }
})

test('the audit log is read-only and labels actors, users and projects', async () => {
  const f = await harness()
  try {
    await f.request('/api/admin/users/' + ids.pending + '/role', 'admin', 'PATCH', { role: 'contractor' })
    await f.request('/api/admin/projects/' + ids.project + '/members', 'admin', 'POST', { userId: ids.pending })
    const entries = (await f.request('/api/admin/audit?limit=10', 'admin')).json.entries
    assert.equal(entries[0].action, 'MEMBER_ADDED'); assert.equal(entries[0].targetLabel, 'Harbor House'); assert.equal(entries[0].detailLabel, 'Pen Ding')
    assert.equal(entries[1].actorLabel, 'Ada Admin'); assert.equal(entries[1].targetLabel, 'Pen Ding')
    for (const method of ['POST', 'DELETE', 'PATCH']) assert.equal((await f.request('/api/admin/audit', 'admin', method, {})).response.status, 404)
  } finally { await f.close() }
})
