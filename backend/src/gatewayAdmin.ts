import { ApiError, type AdminRole, type Gateway } from './contracts.js'
import { configuredClient, databaseError, roleFromName, roleNames, storageReady } from './supabase.js'

const adminRoleNames: Record<AdminRole, string> = { ...roleNames, pending: 'Pending', denied: 'Denied' }
function adminRoleFromName(name: string | null): AdminRole | null {
  if (name === 'Pending') return 'pending'
  if (name === 'Denied') return 'denied'
  return roleFromName(name)
}

type AdminMethods = Pick<Gateway, 'adminListUsers' | 'adminSetRole' | 'adminSetActive' | 'adminListProjects' | 'adminCreateProject' | 'adminSetArchived' | 'adminAddMember' | 'adminRemoveMember' | 'adminAudit'>

// Admin operations run with the Admin's own token; RLS and triggers re-check
// the role and write the security_audit rows.
export const adminGateway: AdminMethods = {
  async adminListUsers(token) {
    storageReady()
    const { data, error } = await configuredClient(token).rpc('admin_list_users')
    databaseError(error, 'user')
    return ((data || []) as { user_id: string; email: string; display_name: string; role_name: string | null; is_active: boolean; created_at: string }[])
      .map(row => ({ id: row.user_id, email: row.email, displayName: row.display_name, role: adminRoleFromName(row.role_name), isActive: row.is_active, createdAt: row.created_at }))
  },
  async adminSetRole(token, userId, role) {
    const client = configuredClient(token)
    const found = await client.from('roles').select('role_id').eq('name', adminRoleNames[role]).maybeSingle()
    databaseError(found.error, 'role')
    if (!found.data) throw new ApiError(503, 'The ' + adminRoleNames[role] + ' role is missing. Apply the database migrations.')
    const { data, error } = await client.from('users').update({ role_id: found.data.role_id }).eq('user_id', userId).select('user_id').maybeSingle()
    databaseError(error, 'user')
    if (!data) throw new ApiError(404, 'User is not available')
  },
  async adminSetActive(token, userId, active) {
    const { data, error } = await configuredClient(token).from('users').update({ is_active: active }).eq('user_id', userId).select('user_id').maybeSingle()
    databaseError(error, 'user')
    if (!data) throw new ApiError(404, 'User is not available')
  },
  async adminListProjects(token) {
    storageReady()
    const client = configuredClient(token)
    const [projects, memberships] = await Promise.all([
      client.from('projects').select('project_id,name,timezone,archived_at,manager_id,created_at').order('name'),
      client.from('project_memberships').select('project_id,user_id'),
    ])
    databaseError(projects.error, 'project'); databaseError(memberships.error, 'membership')
    return (projects.data || []).map(row => ({
      id: row.project_id, name: row.name, timezone: row.timezone, archived: Boolean(row.archived_at), managerId: row.manager_id, createdAt: row.created_at,
      memberIds: (memberships.data || []).filter(item => item.project_id === row.project_id).map(item => item.user_id as string),
    }))
  },
  async adminCreateProject(token, input) {
    const { data, error } = await configuredClient(token).from('projects')
      .insert({ name: input.name, timezone: input.timezone, manager_id: input.managerId }).select('project_id,name,timezone,archived_at').single()
    databaseError(error, 'project')
    if (!data) throw new ApiError(503, 'The project was not returned')
    return { id: data.project_id, name: data.name, timezone: data.timezone, archived: Boolean(data.archived_at) }
  },
  async adminSetArchived(token, projectId, archived) {
    const { data, error } = await configuredClient(token).from('projects')
      .update({ archived_at: archived ? new Date().toISOString() : null }).eq('project_id', projectId).select('project_id').maybeSingle()
    databaseError(error, 'project')
    if (!data) throw new ApiError(404, 'Project is not available')
  },
  async adminAddMember(token, projectId, userId) {
    const { error } = await configuredClient(token).from('project_memberships').insert({ project_id: projectId, user_id: userId })
    databaseError(error, 'membership')
  },
  async adminRemoveMember(token, projectId, userId) {
    const { data, error } = await configuredClient(token).from('project_memberships').delete().eq('project_id', projectId).eq('user_id', userId).select('user_id').maybeSingle()
    databaseError(error, 'membership')
    if (!data) throw new ApiError(404, 'Project member is not available')
  },
  async adminAudit(token, limit) {
    const { data, error } = await configuredClient(token).from('security_audit')
      .select('audit_id,actor_id,action,target_type,target_id,detail,occurred_at').order('occurred_at', { ascending: false }).limit(limit)
    databaseError(error, 'audit')
    return (data || []).map(row => ({ id: row.audit_id, actorId: row.actor_id, action: row.action, targetType: row.target_type, targetId: row.target_id, detail: row.detail, occurredAt: row.occurred_at }))
  },
}
