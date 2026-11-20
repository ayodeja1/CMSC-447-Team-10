import test from 'node:test'
import assert from 'node:assert/strict'
import { ApiError } from './contracts.js'
import { supabaseGateway } from './gateway.js'
import { mockSupabase, rows } from './testing/mockSupabase.js'

const user = '44444444-4444-4444-8444-444444444444', project = '66666666-6666-4666-8666-666666666666', roleId = '88888888-8888-4888-8888-888888888888'

test('admin gateway uses the admin RPC, role lookups and membership tables with the Admin token', async () => {
  let updated = true
  const mock = await mockSupabase(call => {
    if (call.path === '/rest/v1/rpc/admin_list_users') return { body: [{ user_id: user, email: 'p@x.co', display_name: 'Pen', role_name: 'Pending', is_active: true, created_at: 'now' }] }
    if (call.path === '/rest/v1/roles') { assert.equal(call.query.get('name'), 'eq.Denied'); return rows(call, [{ role_id: roleId }]) }
    if (call.path === '/rest/v1/users') { assert.deepEqual(call.body, { role_id: roleId }); return rows(call, updated ? [{ user_id: user }] : []) }
    if (call.path === '/rest/v1/projects') return rows(call, [{ project_id: project, name: 'Harbor', timezone: 'UTC', archived_at: null, manager_id: null, created_at: 'now' }])
    if (call.path === '/rest/v1/project_memberships') return rows(call, [{ project_id: project, user_id: user }])
    if (call.path === '/rest/v1/security_audit') return rows(call, [{ audit_id: 'a', actor_id: user, action: 'ROLE_ASSIGNED', target_type: 'user', target_id: user, detail: null, occurred_at: 'now' }])
    return undefined
  })
  try {
    assert.deepEqual((await supabaseGateway.adminListUsers('admin-token'))[0], { id: user, email: 'p@x.co', displayName: 'Pen', role: 'pending', isActive: true, createdAt: 'now' })
    await supabaseGateway.adminSetRole('admin-token', user, 'denied')
    updated = false
    await assert.rejects(supabaseGateway.adminSetRole('admin-token', user, 'denied'), error => error instanceof ApiError && error.status === 404)
    assert.deepEqual((await supabaseGateway.adminListProjects('admin-token'))[0].memberIds, [user])
    assert.equal((await supabaseGateway.adminAudit('admin-token', 5))[0].action, 'ROLE_ASSIGNED')
    assert.equal(mock.calls.find(call => call.path === '/rest/v1/security_audit')!.query.get('limit'), '5')
    assert.ok(mock.calls.every(call => call.authorization === 'Bearer admin-token'))
  } finally { await mock.close() }
})
