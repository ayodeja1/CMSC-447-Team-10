// Isolated browser-test fixture. Never imported by the application entry point.
import { randomUUID } from 'node:crypto'
import { createApp } from '../src/app.js'
import { ApiError, type Actor, type Gateway, type Ticket } from '../src/contracts.js'
import type { TicketRole } from '../../shared/ticketPolicy.mjs'

if (process.env.NODE_ENV !== 'test' || process.env.SCRUM53_BROWSER_FIXTURE !== '1') {
  throw new Error('Browser fixtures require explicit test-only activation')
}
const revision = '11111111-1111-4111-8111-111111111111'
const creator = '44444444-4444-4444-8444-444444444444'
const contractor = '88888888-8888-4888-8888-888888888888'
const fixtureRoles: Record<string, TicketRole> = { contractor: 'contractor', manager: 'project_manager', admin: 'admin' }
const rows = new Map<string, Ticket>()
const initialId = '33333333-3333-4333-8333-333333333333'
rows.set(initialId, { id: initialId, revision_id: revision, page_no: 1, x_norm: 0.3, y_norm: 0.5, title: 'Fixture door inspection', description: 'Isolated test data', status: 'open', creator_id: creator, assignee_id: contractor, comments: [] })
let sequence = 0
let revoked = false
const gateway: Gateway = {
  async signIn(email, password) {
    const role = email.split('@')[0]
    if (!Object.hasOwn(fixtureRoles, role) || password !== 'browser-test-password') throw new ApiError(401, 'Email or password is incorrect')
    revoked = false
    return { token: role, expiresAt: Date.now() + 60 * 60 * 1000 }
  },
  async authenticate(token) {
    if (!Object.hasOwn(fixtureRoles, token)) throw new ApiError(401, 'Session expired')
    const roles: Actor['roles'] = revoked ? {} : { [revision]: fixtureRoles[token] }
    return { id: token === 'contractor' ? contractor : creator, roles, labels: { [revision]: 'Fixture ground floor' }, pageCounts: { [revision]: 2 } }
  },
  async list() { return [...rows.values()].map(row => structuredClone(row)) },
  async find(_token, id) { return rows.has(id) ? structuredClone(rows.get(id)!) : null },
  async create(_token, input, author) {
    await new Promise(resolve => setTimeout(resolve, 400))
    if (input.title === 'Storage failure fixture') throw new ApiError(503, 'Fixture storage unavailable')
    const row = { ...input, id: randomUUID(), status: 'open' as const, creator_id: author, comments: [] }
    rows.set(row.id, row); return structuredClone(row)
  },
  async update(_token, ticket, patch) {
    const row = rows.get(ticket.id)!
    if (row.status !== ticket.status) throw new ApiError(409, 'Ticket changed. Reload it')
    const updated = { ...row, ...patch }
    rows.set(row.id, updated); return structuredClone(updated)
  },
  async comment(_token, ticket, text, author, role) {
    if (text === 'Revocation fixture') { revoked = true; throw new ApiError(403, 'Drawing access was revoked') }
    const comment = { id: randomUUID(), text, author_id: author, author_role: role, author_label: role === 'contractor' ? 'Fixture contractor' : 'Fixture manager', created_at: new Date(++sequence * 1000).toISOString() }
    rows.get(ticket.id)!.comments.push(comment); return structuredClone(comment)
  },
}
const origin = process.env.CLIENT_ORIGIN || 'http://127.0.0.1:4173'
createApp(gateway, { origin, secureCookies: false }).listen(3001, '127.0.0.1', () => {
  console.log('Isolated browser fixture listening locally; no Supabase connection')
})
