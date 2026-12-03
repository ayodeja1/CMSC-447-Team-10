import type { Request, Router } from 'express'
import { canTicketAction, allowedTicketStatuses, isOverdue, type TicketStatus } from '../../../shared/ticketPolicy.mjs'
import { ApiError, dateValid, detailsValid, limits, type Actor, type Ticket, type TicketPatch } from '../contracts.js'
import { asyncRoute, body, only, uuid, type Http } from '../http.js'

const managers = ['admin', 'project_manager'] as const
const statuses: TicketStatus[] = ['open', 'in_progress', 'ready_for_review', 'closed']

// Ticket routes (S3, S4, All tickets, My Tasks).
export function ticketRoutes(router: Router, http: Http) {
  const { gateway } = http
  const timezoneOf = (actor: Actor, projectId: string) => actor.projects[projectId]?.timezone || 'America/New_York'
  const withOverdue = (actor: Actor, ticket: Ticket) => ({ ...ticket, overdue: isOverdue(ticket, timezoneOf(actor, ticket.project_id)) })

  async function ticketContext(req: Request) {
    const { token, actor } = await http.authenticate(req)
    const ticket = await gateway.find(token, uuid(req.params.id, 'ticket ID'))
    // Hide tickets outside the caller's projects or assignments rather than confirm they exist.
    if (!ticket || !Object.hasOwn(actor.projects, ticket.project_id)) throw new ApiError(404, 'Ticket is not available')
    if (actor.role === 'contractor' && ticket.assignee_id !== actor.id) throw new ApiError(404, 'Ticket is not available')
    return { token, actor, ticket, role: actor.role }
  }

  // BR-07: assignees must be active Contractors on the ticket's project.
  async function assignee(token: string, projectId: string, value: unknown): Promise<string | null> {
    if (value === null || value === '') return null
    const id = uuid(value, 'assignee')
    const people = await gateway.projectPeople(token, projectId)
    if (!people.some(person => person.id === id && person.role === 'contractor')) throw new ApiError(400, 'Choose a Contractor who is a member of this project.')
    return id
  }
  function dueDate(value: unknown): string | null {
    if (value === null || value === '') return null
    if (!dateValid(value)) throw new ApiError(400, 'Enter a valid date.')
    return value
  }

  router.get('/projects', asyncRoute(async (req, res) => {
    const { token } = await http.authenticate(req)
    res.json({ projects: await gateway.listProjects(token) })
  }))

  // Assignee choices for Place/Edit ticket (DV-09).
  router.get('/projects/:id/contractors', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req, [...managers])
    const projectId = uuid(req.params.id, 'project ID')
    http.member(actor, projectId)
    res.json({ contractors: (await gateway.projectPeople(token, projectId)).filter(person => person.role === 'contractor') })
  }))

  // All tickets in a project, filterable (Project Managers and Admins).
  router.get('/projects/:id/tickets', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req, [...managers])
    const projectId = uuid(req.params.id, 'project ID')
    http.member(actor, projectId)
    const { status, contractor, sheet, overdue } = req.query
    if (status !== undefined && !statuses.includes(status as TicketStatus)) throw new ApiError(400, 'Unknown status filter')
    if (contractor !== undefined && contractor !== 'unassigned') uuid(contractor, 'contractor filter')
    if (sheet !== undefined) uuid(sheet, 'sheet filter')
    const tickets = (await gateway.listProjectTickets(token, projectId)).map(ticket => withOverdue(actor, ticket)).filter(ticket =>
      (!status || ticket.status === status) && (!contractor || (contractor === 'unassigned' ? !ticket.assignee_id : ticket.assignee_id === String(contractor).toLowerCase()))
      && (!sheet || ticket.drawing_id === String(sheet).toLowerCase()) && (overdue !== 'true' || ticket.overdue))
    res.json({ tickets, timezone: timezoneOf(actor, projectId) })
  }))

  // My Tasks: tickets assigned to the signed-in Contractor across projects, by due date.
  router.get('/my-tasks', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req, ['contractor'])
    const tickets = (await gateway.listAssigned(token, actor.id)).filter(ticket => ticket.assignee_id === actor.id && Object.hasOwn(actor.projects, ticket.project_id))
      .map(ticket => ({ ...withOverdue(actor, ticket), project_name: actor.projects[ticket.project_id].name }))
      .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || String(a.created_at).localeCompare(String(b.created_at)))
    res.json({ tickets })
  }))

  router.get('/revisions/:revision/tickets', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    const revision = await gateway.revision(token, uuid(req.params.revision, 'drawing ID'))
    if (!revision) throw new ApiError(404, 'Drawing is not available')
    http.member(actor, revision.projectId)
    const contractor = actor.role === 'contractor'
    const found = await gateway.list(token, revision.id, contractor ? actor.id : undefined)
    const tickets = contractor ? found.filter(ticket => ticket.assignee_id === actor.id) : found
    if (tickets.some(ticket => ticket.revision_id !== revision.id)) throw new ApiError(502, 'Unexpected drawing data')
    res.json({ tickets: tickets.map(ticket => withOverdue(actor, ticket)), role: actor.role })
  }))

  router.post('/tickets', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    const input = body(req)
    only(input, ['revision_id', 'page_no', 'x_norm', 'y_norm', 'title', 'description', 'assignee_id', 'due_date'])
    if (!canTicketAction(actor.role, 'add')) throw new ApiError(403, 'Your role cannot create tickets')
    const revision = await gateway.revision(token, uuid(input.revision_id, 'drawing ID'))
    if (!revision) throw new ApiError(404, 'Drawing is not available')
    http.member(actor, revision.projectId, { write: true })
    const description = 'description' in input ? input.description : ''
    if (!detailsValid(input.title, description) || !Number.isInteger(input.page_no) || Number(input.page_no) < 1 || Number(input.page_no) > revision.pageCount ||
      typeof input.x_norm !== 'number' || !Number.isFinite(input.x_norm) || input.x_norm < 0 || input.x_norm > 1 ||
      typeof input.y_norm !== 'number' || !Number.isFinite(input.y_norm) || input.y_norm < 0 || input.y_norm > 1) throw new ApiError(400, 'Invalid ticket information')
    const ticket = await gateway.create(token, {
      revision_id: revision.id, page_no: Number(input.page_no), x_norm: input.x_norm, y_norm: input.y_norm,
      title: String(input.title).trim(), description: String(description).trim(),
      assignee_id: 'assignee_id' in input ? await assignee(token, revision.projectId, input.assignee_id) : null,
      due_date: 'due_date' in input ? dueDate(input.due_date) : null,
    }, actor.id)
    res.status(201).json({ ticket: withOverdue(actor, ticket) })
  }))

  router.get('/tickets/:id', asyncRoute(async (req, res) => {
    const { token, actor, ticket, role } = await ticketContext(req)
    const activity = await gateway.listActivity(token, ticket.id)
    res.json({ ticket: withOverdue(actor, ticket), role, activity, timezone: timezoneOf(actor, ticket.project_id),
      projectName: actor.projects[ticket.project_id].name, archived: actor.projects[ticket.project_id].archived })
  }))

  router.patch('/tickets/:id', asyncRoute(async (req, res) => {
    const { token, actor, ticket, role } = await ticketContext(req)
    http.member(actor, ticket.project_id, { write: true })
    const input = body(req)
    only(input, ['title', 'description', 'status', 'assignee_id', 'due_date'])
    if (Object.keys(input).length === 0) throw new ApiError(400, 'No changes supplied')
    const patch: TicketPatch = {}
    if ('title' in input || 'description' in input) {
      if (!canTicketAction(role, 'edit')) throw new ApiError(403, 'You do not have permission to make this change.')
      const title = 'title' in input ? input.title : ticket.title
      const description = 'description' in input ? input.description : ticket.description
      if (!detailsValid(title, description)) throw new ApiError(400, 'Invalid ticket details')
      patch.title = String(title).trim(); patch.description = String(description).trim()
    }
    if ('assignee_id' in input || 'due_date' in input) {
      if (!canTicketAction(role, 'edit')) throw new ApiError(403, 'You do not have permission to make this change.')
      if ('assignee_id' in input) patch.assignee_id = await assignee(token, ticket.project_id, input.assignee_id)
      if ('due_date' in input) patch.due_date = dueDate(input.due_date)
    }
    if ('status' in input) {
      if (!allowedTicketStatuses(role, ticket.status).includes(input.status as TicketStatus)) throw new ApiError(403, 'You do not have permission to make this change.')
      patch.status = input.status as TicketStatus
    }
    res.json({ ticket: withOverdue(actor, await gateway.update(token, ticket, patch)) })
  }))

  router.post('/tickets/:id/comments', asyncRoute(async (req, res) => {
    const { token, actor, ticket, role } = await ticketContext(req)
    http.member(actor, ticket.project_id, { write: true })
    if (!canTicketAction(role, 'comment')) throw new ApiError(403, 'Your role cannot comment')
    const input = body(req)
    only(input, ['text'])
    if (typeof input.text !== 'string' || !input.text.trim() || input.text.trim().length > limits.comment) throw new ApiError(400, 'Enter a comment before posting.')
    const comment = await gateway.comment(token, ticket, input.text.trim(), actor.id, role)
    res.status(201).json({ comment })
  }))
}
