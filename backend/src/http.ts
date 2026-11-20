import type { Request, Response, NextFunction, Router } from 'express'
import { ApiError, uuidPattern, type Actor, type Gateway, type Role } from './contracts.js'
import { Sessions, sessionId } from './sessions.js'

export type Handler = (req: Request, res: Response) => Promise<void>
export const asyncRoute = (handler: Handler) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(handler(req, res)).catch(next) }

export type Limiter = Map<string, { count: number; until: number }>

// Shared request helpers handed to every route module.
export class Http {
  constructor(public gateway: Gateway, public sessions: Sessions, public origin: string, public secure: boolean, public now: () => number) {}

  sameOrigin(req: Request) {
    if (req.header('origin') !== this.origin) throw new ApiError(403, 'Request origin is not allowed')
  }

  // Bearer token (scripts/tests) or the opaque session cookie (browser).
  token(req: Request, message = 'Sign in to continue'): string {
    const authorization = req.header('authorization')
    const token = authorization ? authorization.match(/^Bearer ([^\s]+)$/i)?.[1] : this.sessions.get(sessionId(req.header('cookie')))
    if (!token) throw new ApiError(401, message)
    // Cookie-authenticated writes must come from the app's own origin (CSRF).
    if (!['GET', 'HEAD'].includes(req.method) && !authorization) this.sameOrigin(req)
    return token
  }

  async authenticate(req: Request, roles?: Role[]): Promise<{ token: string; actor: Actor }> {
    const token = this.token(req, 'Sign in to access SiteSync')
    const actor = await this.gateway.authenticate(token)
    if (roles && !roles.includes(actor.role)) throw new ApiError(403, 'Your role cannot use this feature')
    return { token, actor }
  }

  // Project content requires membership (no global Admin bypass).
  member(actor: Actor, projectId: string, { write = false } = {}) {
    const project = Object.hasOwn(actor.projects, projectId) ? actor.projects[projectId] : undefined
    if (!project) throw new ApiError(404, 'Project is not available')
    if (write && project.archived) throw new ApiError(409, 'This project is archived and read-only')
    return project
  }

  throttle(store: Limiter, key: string, limit: number, action: string, windowMs = 15 * 60 * 1000) {
    for (const [name, attempt] of store) if (attempt.until <= this.now()) store.delete(name)
    const previous = store.get(key)
    if ((previous?.count || 0) >= limit) throw new ApiError(429, 'Too many ' + action + ' attempts. Try again later')
    if (!previous && store.size >= 10000) throw new ApiError(503, 'Account service is temporarily unavailable')
    store.set(key, { count: (previous?.count || 0) + 1, until: previous?.until || this.now() + windowMs })
  }
}

export function body(req: Request): Record<string, unknown> {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) throw new ApiError(400, 'Invalid request')
  return req.body
}
export function only(input: Record<string, unknown>, keys: string[]) {
  if (Object.keys(input).some(key => !keys.includes(key))) throw new ApiError(400, 'Unexpected fields in request')
}
export function uuid(value: unknown, what = 'ID'): string {
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw new ApiError(400, 'Invalid ' + what)
  return value.toLowerCase()
}
export function text(value: unknown, max: number, message: string, { required = true } = {}): string {
  if (value === undefined && !required) return ''
  if (typeof value !== 'string' || (required && !value.trim()) || value.trim().length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw new ApiError(400, message)
  return value.trim()
}
export type RouteModule = (router: Router, http: Http) => void
