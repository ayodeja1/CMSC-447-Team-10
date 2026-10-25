export const ticketRoles = ['viewer', 'member', 'admin']
export const ticketStatuses = {
  open: 'Open',
  in_progress: 'In progress',
  ready_for_review: 'Ready for review',
  closed: 'Closed',
}

const permissions = {
  viewer: [],
  member: ['add', 'comment', 'status'],
  admin: ['add', 'comment', 'status', 'edit'],
}

// Local interaction policy only. A future API must authenticate users and
// enforce permissions independently; the preview role selector is not security.
export function canTicketAction(role, action) {
  return Object.hasOwn(permissions, role) && permissions[role].includes(action)
}

export function allowedTicketStatuses(role, currentStatus) {
  if (!canTicketAction(role, 'status') || !Object.hasOwn(ticketStatuses, currentStatus)) return []
  if (role === 'admin') return Object.keys(ticketStatuses)
  if (currentStatus === 'closed') return []
  return ['open', 'in_progress', 'ready_for_review']
}
