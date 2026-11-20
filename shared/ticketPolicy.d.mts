export type TicketRole = 'viewer' | 'member' | 'admin' | 'contractor' | 'project_manager'
export type TicketStatus = 'open' | 'in_progress' | 'ready_for_review' | 'closed'
export const ticketRoles: TicketRole[]
export const ticketStatuses: Record<TicketStatus, string>
export function canTicketAction(role: unknown, action: unknown): boolean
export function allowedTicketStatuses(role: unknown, currentStatus: unknown): TicketStatus[]
export const accountRoleLabels: Record<TicketRole, string>
export const storageTicketStatuses: Record<TicketStatus, string>
export function canManagePlanMembers(role: unknown): boolean
export function localDate(timezone: string | null | undefined, now?: Date): string
export function isOverdue(ticket: { status?: string; due_date?: string | null; dueDate?: string | null } | null | undefined, timezone: string | null | undefined, now?: Date): boolean
