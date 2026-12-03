export const ticketRoles = ['viewer', 'member', 'admin', 'contractor', 'project_manager']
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
  contractor: ['comment', 'status'],
  project_manager: ['add', 'comment', 'status', 'edit'],
}

// Shared action policy. Servers must supply a freshly authenticated, scoped
// role; a role submitted by a browser is never proof of access.
export function canTicketAction(role, action) {
  return Object.hasOwn(permissions, role) && permissions[role].includes(action)
}

export function allowedTicketStatuses(role, currentStatus) {
  if (!canTicketAction(role, 'status') || !Object.hasOwn(ticketStatuses, currentStatus)) return []
  if (role === 'admin' || role === 'project_manager') return Object.keys(ticketStatuses)
  if (currentStatus === 'closed') return []
  return ['open', 'in_progress', 'ready_for_review']
}

export function canManagePlanMembers(role) {
  return role === 'admin'
}

export const accountRoleLabels = {
  contractor: 'Contractor', project_manager: 'Project Manager', admin: 'Admin',
  viewer: 'Viewer (preview)', member: 'Member (preview)',
}
export const storageTicketStatuses = {
  open: 'Open', in_progress: 'In Progress', ready_for_review: 'Review', closed: 'Complete',
}

// Calendar date (YYYY-MM-DD) "today" in a project's IANA time zone (BR-08).
export function localDate(timezone, now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone || 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  } catch {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  }
}

// A ticket is overdue when it is not Complete and its due date is before
// today in the project's time zone.
export function isOverdue(ticket, timezone, now = new Date()) {
  const due = ticket?.due_date ?? ticket?.dueDate
  if (!due || ticket?.status === 'closed') return false
  return String(due) < localDate(timezone, now)
}
