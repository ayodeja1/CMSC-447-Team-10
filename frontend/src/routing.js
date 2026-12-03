// Pure route-guard and navigation decisions (tested with node --test).
// The server enforces every permission; these only choose what to show.
export const roleLabels = { admin: 'Admin', project_manager: 'Project Manager', contractor: 'Contractor' }
export const managerRoles = ['admin', 'project_manager']

// Returns null when the route may render, otherwise a redirect path or 'forbidden'.
export function guardFor(me, roles = null) {
  if (!me) return '/signin'
  if (me.status === 'pending' || me.status === 'denied' || me.status === 'inactive' || me.status === 'unprovisioned') return '/pending'
  if (me.status !== 'active') return '/signin'
  if (roles && !roles.includes(me.role)) return 'forbidden'
  return null
}

// Where a signed-in user lands from /, /signin or after approval.
export function homeFor(me) {
  const blocked = guardFor(me)
  if (blocked) return blocked
  return me.role === 'contractor' ? '/my-tasks' : '/projects'
}

export function navItems(me, projectId) {
  const project = projectId ? '/projects/' + projectId : null
  const items = [
    { key: 'sheets', label: 'Sheets', to: project ? project + '/sheets' : '/projects' },
    { key: 'tickets', label: 'Tickets', to: project ? project + '/tickets' : '/projects', roles: managerRoles },
    { key: 'tasks', label: 'My Tasks', to: '/my-tasks', roles: ['contractor'] },
    { key: 'documents', label: 'Documents', to: project ? project + '/documents' : '/projects' },
    { key: 'notifications', label: 'Notifications', to: '/notifications' },
    { key: 'help', label: 'Help', to: '/help' },
    { key: 'settings', label: 'Settings', to: '/settings' },
    { key: 'admin', label: 'Admin', to: '/admin', roles: ['admin'] },
  ]
  return items.filter(item => !item.roles || item.roles.includes(me?.role))
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  return (parts.length > 1 ? parts[0][0] + parts.at(-1)[0] : (parts[0] || '?').slice(0, 2)).toUpperCase()
}
