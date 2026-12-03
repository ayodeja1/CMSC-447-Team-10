import { storageTicketStatuses, type TicketStatus } from '../../shared/ticketPolicy.mjs'
import { ApiError, type Role, type Ticket, type TicketComment } from './contracts.js'

export const ticketSelection = 'ticket_id,revision_id,page_no,x_norm,y_norm,title,description,status,creator_id,assignee_id,due_date,created_at,updated_at,' +
  'assignee:users!tickets_assignee_id_fkey(display_name),' +
  'revision:drawing_revisions!tickets_revision_id_fkey(drawing:drawings!drawing_revisions_drawing_id_fkey(drawing_id,project_id,title,sheet_number)),' +
  'comments:comments!comments_ticket_id_fkey(comment_id,body,author_id,created_at,author:users!comments_author_id_fkey(display_name))'
export type RawComment = { comment_id: string; body: string; author_id: string; created_at?: string; author?: { display_name?: string } | null }
export function rowComment(row: RawComment, role?: Role): TicketComment {
  return { id: row.comment_id, text: row.body, author_id: row.author_id, author_role: role || null,
    author_label: row.author?.display_name || 'Project participant', created_at: row.created_at }
}
export const statusFromStorage = (value: unknown) => Object.entries(storageTicketStatuses).find(([, stored]) => stored === value)?.[0] as TicketStatus | undefined
export function rowTicket(data: unknown): Ticket {
  const row = data as Record<string, unknown> & { comments?: RawComment[]; assignee?: { display_name?: string } | null; revision?: { drawing?: { drawing_id: string; project_id: string; title: string; sheet_number?: string } } }
  const status = statusFromStorage(row.status)
  if (!status) throw new ApiError(502, 'Unrecognized saved ticket status')
  const drawing = row.revision?.drawing
  if (!drawing) throw new ApiError(502, 'Ticket drawing is unavailable')
  const comments = (row.comments || []).map(item => rowComment(item)).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || '') || a.id.localeCompare(b.id))
  return {
    id: String(row.ticket_id), revision_id: String(row.revision_id), project_id: drawing.project_id, drawing_id: drawing.drawing_id,
    sheet_title: drawing.title, sheet_number: drawing.sheet_number || '', page_no: Number(row.page_no), x_norm: Number(row.x_norm), y_norm: Number(row.y_norm),
    title: String(row.title), description: String(row.description), status, creator_id: String(row.creator_id),
    assignee_id: (row.assignee_id as string | null) || null, assignee_label: row.assignee?.display_name || null, due_date: (row.due_date as string | null) || null,
    created_at: row.created_at as string | undefined, updated_at: row.updated_at as string | undefined, comments,
  }
}

