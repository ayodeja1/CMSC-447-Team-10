import type { Router } from 'express'
import { ApiError, limits, timezoneValid, type AdminRole } from '../contracts.js'
import { asyncRoute, body, only, text, uuid, type Http } from '../http.js'

const roleChoices: AdminRole[] = ['admin', 'project_manager', 'contractor', 'pending', 'denied']
const approvedRoles = ['admin', 'project_manager', 'contractor']

// S9 Admin. Every route requires the Admin role; RLS enforces the same rules.
export function adminRoutes(router: Router, http: Http) {
  const { gateway } = http
  const admin = (req: Parameters<typeof http.authenticate>[0]) => http.authenticate(req, ['admin'])

  router.get('/admin/users', asyncRoute(async (req, res) => {
    const { token } = await admin(req)
    res.json({ users: await gateway.adminListUsers(token) })
  }))

  // Approve (assign a real role), deny ('denied') or move back to 'pending'.
  router.patch('/admin/users/:id/role', asyncRoute(async (req, res) => {
    const { token, actor } = await admin(req)
    const target = uuid(req.params.id, 'user ID')
    const input = body(req)
    only(input, ['role'])
    if (!roleChoices.includes(input.role as AdminRole)) throw new ApiError(400, 'Choose Admin, Project Manager, Contractor, Pending or Denied')
    if (target === actor.id) throw new ApiError(409, 'Admins cannot change their own role')
    if (!(await gateway.adminListUsers(token)).some(user => user.id === target)) throw new ApiError(404, 'User is not available')
    await gateway.adminSetRole(token, target, input.role as AdminRole)
    res.json({ updated: true })
  }))

  router.patch('/admin/users/:id', asyncRoute(async (req, res) => {
    const { token, actor } = await admin(req)
    const target = uuid(req.params.id, 'user ID')
    const input = body(req)
    only(input, ['isActive'])
    if (typeof input.isActive !== 'boolean') throw new ApiError(400, 'isActive must be true or false')
    if (target === actor.id) throw new ApiError(409, 'Admins cannot deactivate themselves')
    if (!(await gateway.adminListUsers(token)).some(user => user.id === target)) throw new ApiError(404, 'User is not available')
    await gateway.adminSetActive(token, target, input.isActive)
    res.json({ updated: true })
  }))

  router.get('/admin/projects', asyncRoute(async (req, res) => {
    const { token } = await admin(req)
    res.json({ projects: await gateway.adminListProjects(token) })
  }))

  router.post('/admin/projects', asyncRoute(async (req, res) => {
    const { token } = await admin(req)
    const input = body(req)
    only(input, ['name', 'timezone', 'managerId'])
    const name = text(input.name, limits.projectName, 'Enter a project name of 120 characters or fewer.')
    const timezone = input.timezone === undefined ? 'America/New_York' : input.timezone
    if (!timezoneValid(timezone)) throw new ApiError(400, 'Choose a valid time zone')
    let managerId: string | null = null
    if (input.managerId !== undefined && input.managerId !== null && input.managerId !== '') {
      managerId = uuid(input.managerId, 'manager')
      const manager = (await gateway.adminListUsers(token)).find(user => user.id === managerId)
      if (!manager || manager.role !== 'project_manager' || !manager.isActive) throw new ApiError(400, 'The project manager must be an active Project Manager')
    }
    res.status(201).json({ project: await gateway.adminCreateProject(token, { name, timezone, managerId }) })
  }))

  router.patch('/admin/projects/:id', asyncRoute(async (req, res) => {
    const { token } = await admin(req)
    const projectId = uuid(req.params.id, 'project ID')
    const input = body(req)
    only(input, ['archived'])
    if (typeof input.archived !== 'boolean') throw new ApiError(400, 'archived must be true or false')
    if (!(await gateway.adminListProjects(token)).some(project => project.id === projectId)) throw new ApiError(404, 'Project is not available')
    await gateway.adminSetArchived(token, projectId, input.archived)
    res.json({ updated: true })
  }))

  router.get('/admin/projects/:id/members', asyncRoute(async (req, res) => {
    const { token } = await admin(req)
    const projectId = uuid(req.params.id, 'project ID')
    const [projects, users] = await Promise.all([gateway.adminListProjects(token), gateway.adminListUsers(token)])
    const project = projects.find(item => item.id === projectId)
    if (!project) throw new ApiError(404, 'Project is not available')
    res.json({ members: users.filter(user => project.memberIds.includes(user.id)) })
  }))

  router.post('/admin/projects/:id/members', asyncRoute(async (req, res) => {
    const { token } = await admin(req)
    const projectId = uuid(req.params.id, 'project ID')
    const input = body(req)
    only(input, ['userId'])
    const userId = uuid(input.userId, 'user ID')
    const [projects, users] = await Promise.all([gateway.adminListProjects(token), gateway.adminListUsers(token)])
    const project = projects.find(item => item.id === projectId)
    if (!project) throw new ApiError(404, 'Project is not available')
    if (project.archived) throw new ApiError(409, 'This project is archived and read-only')
    const user = users.find(item => item.id === userId)
    if (!user || !user.isActive || !approvedRoles.includes(user.role || '')) throw new ApiError(400, 'Only active, approved users can be added to a project')
    if (project.memberIds.includes(userId)) throw new ApiError(409, 'That user is already a member')
    await gateway.adminAddMember(token, projectId, userId)
    res.status(201).json({ added: true })
  }))

  router.delete('/admin/projects/:id/members/:user', asyncRoute(async (req, res) => {
    const { token, actor } = await admin(req)
    const projectId = uuid(req.params.id, 'project ID'), userId = uuid(req.params.user, 'user ID')
    if (userId === actor.id) throw new ApiError(409, 'Admins cannot remove their own project access')
    const project = (await gateway.adminListProjects(token)).find(item => item.id === projectId)
    if (!project || !project.memberIds.includes(userId)) throw new ApiError(404, 'Project member is not available')
    await gateway.adminRemoveMember(token, projectId, userId)
    res.json({ removed: true })
  }))

  // Read-only audit log with names resolved for display.
  router.get('/admin/audit', asyncRoute(async (req, res) => {
    const { token } = await admin(req)
    const limit = Math.min(500, Math.max(1, Number.parseInt(String(req.query.limit || '200'), 10) || 200))
    const [entries, users, projects] = await Promise.all([gateway.adminAudit(token, limit), gateway.adminListUsers(token), gateway.adminListProjects(token)])
    const userName = new Map(users.map(user => [user.id, user.displayName || user.email]))
    const projectName = new Map(projects.map(project => [project.id, project.name]))
    res.json({ entries: entries.map(entry => ({
      ...entry,
      actorLabel: userName.get(entry.actorId) || 'Unknown user',
      targetLabel: (entry.targetType === 'user' ? userName : projectName).get(entry.targetId) || 'Removed record',
      detailLabel: entry.action.startsWith('MEMBER_') && entry.detail ? userName.get(entry.detail) || entry.detail : entry.detail,
    })) })
  }))
}
