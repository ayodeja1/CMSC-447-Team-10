// Markup geometry and layer helpers. Points are fractions (0..1) of the page,
// so markups stay anchored when the drawing is panned, zoomed or resized.
export const defaultLayer = 'Default'
export const suggestedLayers = ['Default', 'Field notes', 'Punch items', 'Review']
export const maxPoints = 2000

export function drawingPoint(clientX, clientY, bounds) {
  if (bounds.width <= 0 || bounds.height <= 0) return null
  return {
    x: Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width)),
    y: Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height)),
  }
}

export function strokePath(points) {
  if (!points?.length) return ''
  const list = points.map(point => Array.isArray(point) ? { x: point[0], y: point[1] } : point)
  const path = list.map(({ x, y }, index) => `${index ? 'L' : 'M'} ${x} ${y}`).join(' ')
  // A zero-length line with round caps makes a click visible as a dot.
  return list.length === 1 ? `${path} L ${list[0].x} ${list[0].y}` : path
}

// Converts a drawn stroke to the API's [[x, y], …] form, thinning very long strokes.
export function toApiPoints(points) {
  const clean = (points || []).filter(point => Number.isFinite(point?.x) && Number.isFinite(point?.y))
  const step = Math.max(1, Math.ceil(clean.length / maxPoints))
  const kept = clean.filter((_, index) => index % step === 0 || index === clean.length - 1)
  return kept.slice(0, maxPoints).map(({ x, y }) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4])
}

// Layer names present on a revision plus the suggested defaults, Default first.
export function layersOf(markups) {
  const names = new Set(suggestedLayers)
  for (const markup of markups || []) if (markup?.layer) names.add(markup.layer)
  return [...names]
}

export function visibleMarkups(markups, page, hiddenLayers) {
  return (markups || []).filter(markup => markup.page === page && !hiddenLayers?.has(markup.layer))
}

export function validLayerName(name) {
  return typeof name === 'string' && name.trim().length > 0 && name.trim().length <= 60
}
