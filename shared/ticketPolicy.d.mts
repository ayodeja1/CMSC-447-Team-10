export type TicketRole = 'viewer' | 'member' | 'admin'
export type TicketStatus = 'open' | 'in_progress' | 'ready_for_review' | 'closed'
export const ticketRoles: TicketRole[]
export const ticketStatuses: Record<TicketStatus, string>
export function canTicketAction(role: unknown, action: unknown): boolean
export function allowedTicketStatuses(role: unknown, currentStatus: unknown): TicketStatus[]
