import type { TicketRole, TicketStatus } from '../../shared/ticketPolicy.mjs'

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export interface Actor { id: string; roles: Record<string, TicketRole>; labels: Record<string, string>; pageCounts: Record<string, number> }
export interface TicketComment { id: string; text: string; author_id: string; author_role?: TicketRole | null; created_at?: string; author_label?: string }
export interface Ticket {
  id: string; revision_id: string; page_no: number; x_norm: number; y_norm: number
  title: string; description: string; status: TicketStatus; creator_id: string; assignee_id?: string | null; comments: TicketComment[]
}
export interface PlanMember { id: string; label: string; role: string }
export type NewTicket = Pick<Ticket, 'revision_id' | 'page_no' | 'x_norm' | 'y_norm' | 'title' | 'description'>
export type TicketPatch = Partial<Pick<Ticket, 'title' | 'description' | 'status'>>
export interface Gateway {
  signIn(email: string, password: string): Promise<{ token: string; expiresAt: number }>
  authenticate(token: string): Promise<Actor>
  list(token: string, revision: string, assignee?: string): Promise<Ticket[]>
  find(token: string, id: string): Promise<Ticket | null>
  create(token: string, input: NewTicket, author: string): Promise<Ticket>
  update(token: string, ticket: Ticket, patch: TicketPatch): Promise<Ticket>
  comment(token: string, ticket: Ticket, text: string, author: string, role: TicketRole): Promise<TicketComment>
  listMembers(token: string, revision: string): Promise<PlanMember[]>
  removeMember(token: string, revision: string, user: string): Promise<void>
}
export function roleFor(actor: Actor, revision: string): TicketRole {
  const role = Object.hasOwn(actor.roles, revision) ? actor.roles[revision] : undefined
  if (role !== 'contractor' && role !== 'project_manager' && role !== 'admin') throw new ApiError(403, 'Drawing access denied')
  return role
}
export function detailsValid(title: unknown, description: unknown): boolean {
  return typeof title === 'string' && title.trim().length > 0 && title.trim().length <= 120 &&
    typeof description === 'string' && description.trim().length > 0 && description.trim().length <= 4000
}
