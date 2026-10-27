import { canManagePlanMembers } from './ticketPermissions.js'

export const initialPlanMembers = [
  { id: 'usr-1', name: 'Rukvith Challa', email: 'rukvith@umbc.edu', role: 'admin' },
  { id: 'usr-2', name: 'Ayodeji Adesina', email: 'ayodeji@umbc.edu', role: 'project_manager' },
  { id: 'usr-3', name: 'Zakari Joseph', email: 'zakari@umbc.edu', role: 'contractor' },
  { id: 'usr-4', name: 'Alex Rivera', email: 'alex.rivera@contractor.test', role: 'contractor' },
  { id: 'usr-5', name: 'Morgan Vance', email: 'morgan.v@subcontract.test', role: 'viewer' },
]

export function removeMemberFromPlan(members, memberIdToRemove, actorRole) {
  if (!canManagePlanMembers(actorRole)) {
    throw new Error('Only administrators can remove people from plans')
  }
  if (!Array.isArray(members)) return []
  return members.filter(member => member.id !== memberIdToRemove)
}

export function planMemberReducer(state, action) {
  switch (action.type) {
    case 'remove':
      return removeMemberFromPlan(state, action.memberId, action.role)
    case 'reset':
      return initialPlanMembers
    default:
      return state
  }
}
