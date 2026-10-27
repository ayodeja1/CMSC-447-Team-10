export const initialTickets = { items: [], nextId: 1 }

export function ticketReducer(state, action) {
  if (action.type === 'reset') return initialTickets
  if (action.type !== 'add') return state
  const { title, description = '', position, page } = action
  if (!title.trim() || !Number.isInteger(page) || page < 1 || !position ||
    !Number.isFinite(position.x) || !Number.isFinite(position.y) ||
    position.x < 0 || position.x > 1 || position.y < 0 || position.y > 1) return state
  const ticket = { id: state.nextId, page, position: { ...position }, title: title.trim(), description: description.trim() }
  return { items: [...state.items, ticket], nextId: state.nextId + 1 }
}

export function ticketsForPage(tickets, page) {
  return tickets.filter(ticket => ticket.page === page)
}
