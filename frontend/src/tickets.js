import { allowedTicketStatuses, canTicketAction } from './ticketPermissions.js'

export const initialTickets = { items: [], nextId: 1 }

function validDetails(title, description) {
  return typeof title === 'string' && title.trim().length > 0 && title.trim().length <= 150 &&
    typeof description === 'string' && description.trim().length <= 2000
}

export function ticketReducer(state, action) {
  if (action.type === 'reset') return initialTickets
  if (!canTicketAction(action.role, action.type)) return state
  if (action.type === 'add') {
    const { title, description = '', position, page } = action
    if (!validDetails(title, description) || !Number.isInteger(page) || page < 1 || !position ||
      !Number.isFinite(position.x) || !Number.isFinite(position.y) ||
      position.x < 0 || position.x > 1 || position.y < 0 || position.y > 1) return state
    const ticket = {
      id: state.nextId, page, position: { ...position }, title: title.trim(),
      description: description.trim(), status: 'open', comments: [],
    }
    return { items: [...state.items, ticket], nextId: state.nextId + 1 }
  }
  const ticket = state.items.find(item => item.id === action.id)
  if (!ticket) return state
  let updated
  if (action.type === 'edit') {
    if (!validDetails(action.title, action.description)) return state
    updated = { ...ticket, title: action.title.trim(), description: action.description.trim() }
  } else if (action.type === 'status') {
    if (!allowedTicketStatuses(action.role, ticket.status).includes(action.status) || action.status === ticket.status) return state
    updated = { ...ticket, status: action.status }
  } else if (action.type === 'comment') {
    if (typeof action.text !== 'string' || !action.text.trim() || action.text.trim().length > 2000) return state
    updated = { ...ticket, comments: [...ticket.comments, {
      id: ticket.comments.length + 1, text: action.text.trim(), role: action.role,
    }] }
  } else return state
  return { ...state, items: state.items.map(item => item.id === ticket.id ? updated : item) }
}

export function ticketsForPage(tickets, page) {
  return tickets.filter(ticket => ticket.page === page)
}
