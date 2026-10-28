import test from 'node:test'
import assert from 'node:assert/strict'
import {
  initialPlanMembers,
  removeMemberFromPlan,
  planMemberReducer,
} from './planMembers.js'
import { canManagePlanMembers } from './ticketPermissions.js'

test('canManagePlanMembers grants permission strictly to administrators', () => {
  assert.equal(canManagePlanMembers('admin'), true)
  for (const role of ['viewer', 'member', 'contractor', 'project_manager', null, undefined, 'unknown']) {
    assert.equal(canManagePlanMembers(role), false)
  }
})

test('admins can remove people from plans', () => {
  const result = removeMemberFromPlan(initialPlanMembers, 'usr-4', 'admin')
  assert.equal(result.length, initialPlanMembers.length - 1)
  assert.ok(!result.some(m => m.id === 'usr-4'))
})

test('non-admins cannot remove people from plans and throw an error', () => {
  for (const role of ['viewer', 'member', 'contractor', 'project_manager']) {
    assert.throws(
      () => removeMemberFromPlan(initialPlanMembers, 'usr-4', role),
      /Only administrators can remove people from plans/
    )
  }
})

test('attempting to remove a nonexistent member ID leaves the member list unchanged', () => {
  const result = removeMemberFromPlan(initialPlanMembers, 'nonexistent-id', 'admin')
  assert.equal(result.length, initialPlanMembers.length)
})

test('planMemberReducer processes removal and reset actions correctly', () => {
  const stateAfterRemove = planMemberReducer(initialPlanMembers, {
    type: 'remove',
    memberId: 'usr-3',
    role: 'admin',
  })
  assert.equal(stateAfterRemove.length, initialPlanMembers.length - 1)
  assert.ok(!stateAfterRemove.some(m => m.id === 'usr-3'))

  const resetState = planMemberReducer(stateAfterRemove, { type: 'reset' })
  assert.deepEqual(resetState, initialPlanMembers)
})
