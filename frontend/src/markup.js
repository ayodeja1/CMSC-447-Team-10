export const emptyHistory = { past: [], present: [], future: [] }

export function markupReducer(state, action) {
  if (action.type === 'reset') return {}
  const history = state[action.page] || emptyHistory
  let next
  switch (action.type) {
    case 'add':
      if (!action.stroke.points.length) return state
      next = { past: [...history.past, history.present], present: [...history.present, action.stroke], future: [] }
      break
    case 'clear':
      if (!history.present.length) return state
      next = { past: [...history.past, history.present], present: [], future: [] }
      break
    case 'undo':
      if (!history.past.length) return state
      next = { past: history.past.slice(0, -1), present: history.past.at(-1), future: [history.present, ...history.future] }
      break
    case 'redo':
      if (!history.future.length) return state
      next = { past: [...history.past, history.present], present: history.future[0], future: history.future.slice(1) }
      break
    default:
      return state
  }
  return { ...state, [action.page]: next }
}

// Store fractions of the drawing bounds, independent of its zoom and size.
export function drawingPoint(clientX, clientY, bounds) {
  if (bounds.width <= 0 || bounds.height <= 0) return null
  return {
    x: Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width)),
    y: Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height)),
  }
}

export function strokePath(points) {
  if (!points.length) return ''
  const path = points.map(({ x, y }, index) => `${index ? 'L' : 'M'} ${x} ${y}`).join(' ')
  // A zero-length line with round caps makes a click visible as a dot.
  return points.length === 1 ? `${path} L ${points[0].x} ${points[0].y}` : path
}
