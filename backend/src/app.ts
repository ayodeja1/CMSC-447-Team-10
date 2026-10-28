import express, { type Request, type Response, type NextFunction } from 'express'
import cors from 'cors'
import { canTicketAction, allowedTicketStatuses, type TicketStatus } from '../../shared/ticketPolicy.mjs'
import { ApiError, uuidPattern, roleFor, detailsValid, type Gateway, type Actor, type TicketPatch } from './contracts.js'
import { Sessions, sessionId, sessionCookie } from './sessions.js'

export function createApp(gateway: Gateway, options: { origin?: string; secureCookies?: boolean; sessions?: Sessions; now?: () => number } = {}) {
  const app = express()
  app.disable('x-powered-by')
  const origin = options.origin || process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5173'
  const secure = options.secureCookies ?? process.env.NODE_ENV === 'production'
  const sessions = options.sessions || new Sessions()
  const now = options.now || Date.now
  const attempts = new Map<string, { count: number; until: number }>()
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next() })
  app.use(cors({ origin, credentials: true }))
  app.use(express.json({ limit: '32kb' }))
  app.get('/health', (_req, res) => { res.json({ status: 'ok', service: 'sitesync-backend' }) })
  const asyncRoute = (handler: (req: Request, res: Response) => Promise<void>) =>
    (req: Request, res: Response, next: NextFunction) => { Promise.resolve(handler(req, res)).catch(next) }
  function sameOrigin(req: Request) {
    if (req.header('origin') !== origin) throw new ApiError(403, 'Request origin is not allowed')
  }
  async function authenticate(req: Request): Promise<{ token: string; actor: Actor }> {
    const authorization = req.header('authorization')
    const token = authorization ? authorization.match(/^Bearer ([^\s]+)$/i)?.[1] : sessions.get(sessionId(req.header('cookie')))
    if (!token) throw new ApiError(401, 'Sign in to access saved tickets')
    if (!['GET', 'HEAD'].includes(req.method) && !authorization) sameOrigin(req)
    const actor = await gateway.authenticate(token)
    return { token, actor }
  }
  function uuid(value: unknown): string {
    if (typeof value !== 'string' || !uuidPattern.test(value)) throw new ApiError(400, 'Invalid drawing or ticket ID')
    return value.toLowerCase()
  }
  async function ticketContext(req: Request) {
    const { token, actor } = await authenticate(req)
    const ticket = await gateway.find(token, uuid(req.params.id))
    if (!ticket) throw new ApiError(404, 'Ticket is not available')
    const role = roleFor(actor, ticket.revision_id)
    if (role === 'contractor' && ticket.assignee_id !== actor.id) throw new ApiError(404, 'Ticket is not available')
    return { token, actor, ticket, role }
  }
  function body(req: Request): Record<string, unknown> {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) throw new ApiError(400, 'Invalid request')
    return req.body
  }
  function only(input: Record<string, unknown>, keys: string[]) {
    if (Object.keys(input).some(key => !keys.includes(key))) throw new ApiError(400, 'Unexpected ticket fields')
  }
  app.post('/api/session', asyncRoute(async (req, res) => {
    sameOrigin(req)
    const ip = req.ip || 'unknown'
    for (const [key, attempt] of attempts) if (attempt.until <= now()) attempts.delete(key)
    const previous = attempts.get(ip)
    if ((previous?.count || 0) >= 10) throw new ApiError(429, 'Too many sign-in attempts. Try again later')
    if (!previous && attempts.size >= 10000) throw new ApiError(503, 'Sign-in is temporarily unavailable')
    attempts.set(ip, { count: (previous?.count || 0) + 1, until: previous?.until || now() + 15 * 60 * 1000 })
    const input = body(req)
    only(input, ['email', 'password'])
    if (typeof input.email !== 'string' || input.email.length > 254 || !input.email.trim() ||
      typeof input.password !== 'string' || !input.password || input.password.length > 1024) throw new ApiError(400, 'Enter your email and password')
    const signedIn = await gateway.signIn(input.email.trim(), input.password)
    const session = sessions.create(signedIn.token, signedIn.expiresAt)
    sessions.remove(sessionId(req.header('cookie')))
    attempts.delete(ip)
    res.setHeader('Set-Cookie', sessionCookie(session.id, session.maxAge, secure))
    res.json({ signedIn: true })
  }))
  app.get('/api/session', asyncRoute(async (req, res) => {
    const { actor } = await authenticate(req)
    res.json({ user: { id: actor.id }, revisions: Object.entries(actor.roles).map(([id, role]) => ({ id, role, label: actor.labels[id] || 'Saved drawing', pageCount: actor.pageCounts[id] })) })
  }))
  app.delete('/api/session', asyncRoute(async (req, res) => {
    sameOrigin(req)
    sessions.remove(sessionId(req.header('cookie')))
    res.setHeader('Set-Cookie', sessionCookie('', 0, secure))
    res.json({ signedIn: false })
  }))
  app.get('/api/revisions/:revision/tickets', asyncRoute(async (req, res) => {
    const { token, actor } = await authenticate(req)
    const revision = uuid(req.params.revision)
    const role = roleFor(actor, revision)
    const found = await gateway.list(token, revision, role === 'contractor' ? actor.id : undefined)
    const tickets = role === 'contractor' ? found.filter(ticket => ticket.assignee_id === actor.id) : found
    if (tickets.some(ticket => ticket.revision_id !== revision)) throw new ApiError(502, 'Unexpected drawing data')
    res.json({ tickets, role })
  }))
  app.get('/api/revisions/:revision/members', asyncRoute(async (req, res) => {
    const { token, actor } = await authenticate(req)
    const revision = uuid(req.params.revision)
    if (roleFor(actor, revision) !== 'admin') throw new ApiError(403, 'Only an Admin can manage plan members')
    res.json({ members: await gateway.listMembers(token, revision) })
  }))
  app.delete('/api/revisions/:revision/members/:user', asyncRoute(async (req, res) => {
    const { token, actor } = await authenticate(req)
    const revision = uuid(req.params.revision), user = uuid(req.params.user)
    if (roleFor(actor, revision) !== 'admin') throw new ApiError(403, 'Only an Admin can remove plan members')
    if (user === actor.id) throw new ApiError(409, 'Admins cannot remove their own plan access')
    await gateway.removeMember(token, revision, user)
    res.json({ removed: true })
  }))
  app.post('/api/tickets', asyncRoute(async (req, res) => {
    const { token, actor } = await authenticate(req)
    const input = body(req)
    only(input, ['revision_id', 'page_no', 'x_norm', 'y_norm', 'title', 'description'])
    const revision = uuid(input.revision_id)
    if (!canTicketAction(roleFor(actor, revision), 'add')) throw new ApiError(403, 'Your role cannot create tickets')
    const description = 'description' in input ? input.description : ''
    if (!Number.isInteger(actor.pageCounts[revision]) || actor.pageCounts[revision] < 1) throw new ApiError(503, 'Drawing page information is unavailable')
    if (!detailsValid(input.title, description) || Number(input.page_no) > actor.pageCounts[revision] || !Number.isInteger(input.page_no) || Number(input.page_no) < 1 ||
      typeof input.x_norm !== 'number' || !Number.isFinite(input.x_norm) || input.x_norm < 0 || input.x_norm > 1 ||
      typeof input.y_norm !== 'number' || !Number.isFinite(input.y_norm) || input.y_norm < 0 || input.y_norm > 1) throw new ApiError(400, 'Invalid ticket information')
    const ticket = await gateway.create(token, {
      revision_id: revision, page_no: Number(input.page_no), x_norm: input.x_norm, y_norm: input.y_norm,
      title: String(input.title).trim(), description: String(description).trim(),
    }, actor.id)
    res.status(201).json({ ticket })
  }))
  app.get('/api/tickets/:id', asyncRoute(async (req, res) => {
    const { ticket, role } = await ticketContext(req)
    res.json({ ticket, role })
  }))
  app.patch('/api/tickets/:id', asyncRoute(async (req, res) => {
    const { token, ticket, role } = await ticketContext(req)
    const input = body(req)
    only(input, ['title', 'description', 'status'])
    if (Object.keys(input).length === 0) throw new ApiError(400, 'No changes supplied')
    const patch: TicketPatch = {}
    if ('title' in input || 'description' in input) {
      if (!canTicketAction(role, 'edit')) throw new ApiError(403, 'Your drawing role cannot edit ticket details')
      const title = 'title' in input ? input.title : ticket.title
      const description = 'description' in input ? input.description : ticket.description
      if (!detailsValid(title, description)) throw new ApiError(400, 'Invalid ticket details')
      patch.title = String(title).trim(); patch.description = String(description).trim()
    }
    if ('status' in input) {
      if (!allowedTicketStatuses(role, ticket.status).includes(input.status as TicketStatus)) throw new ApiError(403, 'Your role cannot make that status change')
      patch.status = input.status as TicketStatus
    }
    res.json({ ticket: await gateway.update(token, ticket, patch) })
  }))
  app.post('/api/tickets/:id/comments', asyncRoute(async (req, res) => {
    const { token, actor, ticket, role } = await ticketContext(req)
    if (!canTicketAction(role, 'comment')) throw new ApiError(403, 'Your role cannot comment')
    const input = body(req)
    only(input, ['text'])
    if (typeof input.text !== 'string' || !input.text.trim() || input.text.trim().length > 2000) throw new ApiError(400, 'Enter a comment up to 2,000 characters')
    const comment = await gateway.comment(token, ticket, input.text.trim(), actor.id, role)
    res.status(201).json({ comment })
  }))
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'API route not found' }) })
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const parserError = error as { type?: string } | null
    if (parserError?.type === 'entity.parse.failed') { res.status(400).json({ error: 'Invalid JSON' }); return }
    if (parserError?.type === 'entity.too.large') { res.status(413).json({ error: 'Request is too large' }); return }
    res.status(error instanceof ApiError ? error.status : 503).json({ error: error instanceof ApiError ? error.message : 'Ticket service is unavailable' })
  })
  return app
}
