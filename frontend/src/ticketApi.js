const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const roles = ['viewer', 'member', 'admin', 'contractor', 'project_manager']
const statuses = ['open', 'in_progress', 'ready_for_review', 'closed']
export class TicketApiError extends Error {
  constructor(message, status = 0) { super(message); this.status = status }
}
export function validId(id) { return typeof id === 'string' && uuidPattern.test(id) }
export async function ticketRequest(path, { method = 'GET', body } = {}, fetcher = fetch) {
  let response
  try {
    response = await fetcher('/api' + path, {
      method, credentials: 'same-origin', headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch { throw new TicketApiError('Account service is unavailable. Your ticket was not changed locally.') }
  let data
  try { data = await response.json() } catch { throw new TicketApiError('The account service returned an unreadable response.', response.status) }
  if (!response.ok) throw new TicketApiError(typeof data?.error === 'string' ? data.error : 'The ticket request failed.', response.status)
  return data
}
export function readSession(data) {
  if (!validId(data?.user?.id) || !Array.isArray(data.revisions)) throw new TicketApiError('Invalid account response')
  const seen = new Set()
  const revisions = data.revisions.map(item => {
    if (!validId(item?.id) || seen.has(item.id) || !roles.includes(item.role) || !Number.isInteger(item.pageCount) || item.pageCount < 1 || typeof item.label !== 'string' || !item.label.trim()) throw new TicketApiError('Invalid drawing access response')
    seen.add(item.id)
    return { id: item.id, role: item.role, label: item.label.slice(0, 150), pageCount: item.pageCount }
  })
  return { user: { id: data.user.id }, revisions }
}
export function soleRevisionToLoad(revisions, { hasFile, user, revisionId, loading, busy, authBusy }) {
  if (!hasFile || !user || revisionId || loading || busy || authBusy || revisions.length !== 1) return ''
  return validId(revisions[0]?.id) ? revisions[0].id : ''
}
export function readComment(row) {
  if (!validId(row?.id) || !validId(row.author_id) || (row.author_role != null && !roles.includes(row.author_role)) ||
    typeof row.text !== 'string' || !row.text.trim() || row.text.length > 2000) throw new TicketApiError('Invalid comment response')
  return { id: row.id, text: row.text, role: row.author_role, authorId: row.author_id, authorLabel: typeof row.author_label === 'string' && row.author_label.trim() ? row.author_label.slice(0, 80) : 'Project participant' }
}
export function readTicket(row, revision, number) {
  if (!validId(row?.id) || row.revision_id !== revision || !Number.isInteger(row.page_no) || row.page_no < 1 ||
    !Number.isFinite(row.x_norm) || row.x_norm < 0 || row.x_norm > 1 || !Number.isFinite(row.y_norm) || row.y_norm < 0 || row.y_norm > 1 ||
    typeof row.title !== 'string' || !row.title.trim() || row.title.length > 120 ||
    typeof row.description !== 'string' || !row.description.trim() || row.description.length > 4000 || !statuses.includes(row.status) || !Array.isArray(row.comments)) throw new TicketApiError('Invalid ticket response')
  const comments = row.comments.map(readComment)
  if (new Set(comments.map(item => item.id)).size !== comments.length) throw new TicketApiError('Duplicate comments in response')
  return { id: row.id, number, page: row.page_no, position: { x: row.x_norm, y: row.y_norm }, title: row.title, description: row.description, status: row.status, comments }
}
export function readTickets(data, revision) {
  if (!Array.isArray(data?.tickets) || !roles.includes(data.role)) throw new TicketApiError('Invalid drawing response')
  const items = data.tickets.map((row, index) => readTicket(row, revision, index + 1))
  if (new Set(items.map(item => item.id)).size !== items.length) throw new TicketApiError('Duplicate tickets in response')
  return { items, role: data.role }
}
// A context generation prevents a late response from changing another drawing
// or the local preview after the user switches files, mode or account.
export function requestContext() {
  let generation = 0
  return { invalidate: () => { generation++ }, capture: () => generation, current: value => value === generation }
}

export function formatTicketToSave(details, position, page, revisionId) {
  if (!validId(revisionId)) throw new TicketApiError('Invalid drawing ID')
  if (!Number.isInteger(page) || page < 1) throw new TicketApiError('Invalid drawing page')
  if (!position || !Number.isFinite(position.x) || position.x < 0 || position.x > 1 ||
      !Number.isFinite(position.y) || position.y < 0 || position.y > 1) {
    throw new TicketApiError('Invalid ticket position on drawing')
  }
  const title = typeof details?.title === 'string' ? details.title.trim() : ''
  if (!title || title.length > 120) throw new TicketApiError('Ticket title must be between 1 and 120 characters')
  const description = typeof details?.description === 'string' ? details.description.trim() : ''
  if (!description || description.length > 4000) throw new TicketApiError('Ticket description must be between 1 and 4000 characters')
  return {
    revision_id: revisionId,
    page_no: page,
    x_norm: Number(position.x.toFixed(6)),
    y_norm: Number(position.y.toFixed(6)),
    title,
    description,
  }
}

export function exportPlanData({ drawingName = 'drawing', revisionId = '', pageCount = 1, tickets = [], markups = {} } = {}) {
  const sanitizedTickets = Array.isArray(tickets) ? tickets.map((ticket, index) => ({
    id: ticket.id,
    number: ticket.number || index + 1,
    page: ticket.page,
    position: ticket.position ? { x: ticket.position.x, y: ticket.position.y } : null,
    title: ticket.title,
    description: ticket.description,
    status: ticket.status,
    comments: Array.isArray(ticket.comments) ? ticket.comments.map(c => ({
      id: c.id,
      text: c.text,
      author: c.authorLabel || 'Project participant',
    })) : [],
  })) : []

  const sanitizedMarkups = {}
  if (markups && typeof markups === 'object') {
    for (const [p, history] of Object.entries(markups)) {
      if (Array.isArray(history?.present) && history.present.length > 0) {
        sanitizedMarkups[p] = history.present.map(stroke => ({
          points: Array.isArray(stroke?.points) ? stroke.points.map(pt => ({ x: pt.x, y: pt.y })) : [],
        }))
      }
    }
  }

  return {
    drawing: drawingName,
    revisionId: revisionId || null,
    exportedAt: new Date().toISOString(),
    pageCount,
    ticketCount: sanitizedTickets.length,
    tickets: sanitizedTickets,
    markups: sanitizedMarkups,
  }
}
