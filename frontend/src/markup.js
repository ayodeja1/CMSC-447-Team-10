export const emptyHistory = { past: [], present: [], future: [] }

const storagePrefix = 'sitesync:markups:'
const validPoint = point => point && Number.isFinite(point.x) && point.x >= 0 && point.x <= 1 && Number.isFinite(point.y) && point.y >= 0 && point.y <= 1
const validStroke = stroke => stroke && Array.isArray(stroke.points) && stroke.points.length > 0 && stroke.points.length <= 10000 && stroke.points.every(validPoint)

export function markupStorageKey(file, revisionId = '') {
  if (!file) return ''
  return storagePrefix + encodeURIComponent(revisionId || [file.name, file.size, file.lastModified, file.type].join(':'))
}

export function loadMarkups(storage, key) {
  if (!storage || !key) return {}
  try {
    const raw = JSON.parse(storage.getItem(key) || '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const state = {}
    for (const [page, strokes] of Object.entries(raw).slice(0, 100)) {
      const number = Number(page)
      if (Number.isInteger(number) && number > 0 && Array.isArray(strokes) && strokes.length <= 1000 && strokes.every(validStroke)) {
        state[number] = { past: [], present: strokes, future: [] }
      }
    }
    return state
  } catch { return {} }
}

export function saveMarkups(storage, key, state) {
  if (!storage || !key) return false
  try {
    const data = Object.fromEntries(Object.entries(state).filter(([, history]) => history.present.length).map(([page, history]) => [page, history.present]))
    if (Object.keys(data).length) storage.setItem(key, JSON.stringify(data)); else storage.removeItem(key)
    return true
  } catch { return false }
}

export function markupReducer(state, action) {
  if (action.type === 'reset') return {}
  if (action.type === 'load') return action.state || {}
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
