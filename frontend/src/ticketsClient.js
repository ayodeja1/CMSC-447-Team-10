import { isOverdue } from './ticketPermissions.js'
import { statusLabels, statusOrder } from './validation.js'

// API ticket row → view model used by the workspace, ticket pages and lists.
export function readTicket(row, number) {
  return {
    id: row.id, number, revisionId: row.revision_id, projectId: row.project_id, sheetId: row.drawing_id,
    sheetTitle: row.sheet_title, sheetNumber: row.sheet_number, page: row.page_no, position: { x: Number(row.x_norm), y: Number(row.y_norm) },
    title: row.title, description: row.description, status: row.status, creatorId: row.creator_id,
    assigneeId: row.assignee_id || null, assigneeLabel: row.assignee_label || null, dueDate: row.due_date || null,
    createdAt: row.created_at, updatedAt: row.updated_at, comments: row.comments || [], activity: row.activity || [],
  }
}

export const readTickets = rows => (rows || []).map((row, index) => readTicket(row, index + 1))

export function ticketFilter(tickets, { status = '', contractor = '', sheet = '', overdue = false } = {}, timezone, now = new Date()) {
  return tickets.filter(ticket => (!status || ticket.status === status)
    && (!contractor || (contractor === 'unassigned' ? !ticket.assigneeId : ticket.assigneeId === contractor))
    && (!sheet || ticket.sheetId === sheet)
    && (!overdue || isOverdue({ status: ticket.status, due_date: ticket.dueDate }, timezone, now)))
}

// Due date ascending (no date last), then newest first.
export function byDueDate(a, b) {
  if (a.dueDate !== b.dueDate) return !a.dueDate ? 1 : !b.dueDate ? -1 : a.dueDate.localeCompare(b.dueDate)
  return String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
}

export function statusCounts(tickets) {
  return Object.fromEntries(statusOrder.map(status => [status, tickets.filter(ticket => ticket.status === status).length]))
}

// "Save plan data" (UIDD S1): tickets and markups of the open revision as JSON.
export function exportPlanData({ drawingName = 'drawing', revisionId = '', pageCount = 1, tickets = [], markups = [] } = {}, now = new Date()) {
  return {
    drawing: drawingName, revisionId: revisionId || null, exportedAt: now.toISOString(), pageCount, ticketCount: tickets.length,
    tickets: tickets.map(ticket => ({
      id: ticket.id, number: ticket.number, page: ticket.page, position: { x: ticket.position.x, y: ticket.position.y },
      title: ticket.title, description: ticket.description, status: statusLabels[ticket.status] || ticket.status,
      assignee: ticket.assigneeLabel || null, dueDate: ticket.dueDate || null,
      comments: (ticket.comments || []).map(comment => ({ id: comment.id, text: comment.text, author: comment.author_label || 'Project participant' })),
    })),
    markups: markups.map(markup => ({ id: markup.id, page: markup.page, layer: markup.layer, points: markup.points })),
  }
}
