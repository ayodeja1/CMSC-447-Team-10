import test from 'node:test'
import assert from 'node:assert/strict'
import { drawingPoint, layersOf, maxPoints, strokePath, toApiPoints, validLayerName, visibleMarkups } from './markup.js'

test('coordinates remain anchored when the drawing is panned, zoomed or resized', () => {
  const point = { clientX: 150, clientY: 80 }
  const original = drawingPoint(point.clientX, point.clientY, { left: 100, top: 40, width: 200, height: 100 })
  const zoomed = drawingPoint(100 + 0.25 * 400 - 50, 40 + 0.4 * 200 - 30, { left: 50, top: 10, width: 400, height: 200 })
  assert.deepEqual(original, { x: 0.25, y: 0.4 }); assert.deepEqual(zoomed, original)
  assert.deepEqual(drawingPoint(0, 0, { left: 10, top: 10, width: 100, height: 100 }), { x: 0, y: 0 })
  assert.equal(drawingPoint(0, 0, { left: 0, top: 0, width: 0, height: 10 }), null)
})

test('a single click produces a visible path; API points work too', () => {
  assert.equal(strokePath([{ x: 0.1, y: 0.2 }]), 'M 0.1 0.2 L 0.1 0.2')
  assert.equal(strokePath([[0.1, 0.2], [0.3, 0.4]]), 'M 0.1 0.2 L 0.3 0.4')
  assert.equal(strokePath([]), '')
})

test('strokes convert to rounded API points and long strokes are thinned', () => {
  assert.deepEqual(toApiPoints([{ x: 0.123456, y: 0.5 }, { x: NaN, y: 1 }]), [[0.1235, 0.5]])
  const long = Array.from({ length: 5001 }, (_, index) => ({ x: index / 5001, y: 0.5 }))
  const thinned = toApiPoints(long)
  assert.ok(thinned.length <= maxPoints); assert.deepEqual(thinned.at(-1), [Math.round(5000 / 5001 * 1e4) / 1e4, 0.5])
})

test('layers list existing names after the defaults, and hidden layers are filtered per page', () => {
  const markups = [{ page: 1, layer: 'Default' }, { page: 1, layer: 'Electrical' }, { page: 2, layer: 'Default' }]
  assert.deepEqual(layersOf(markups), ['Default', 'Field notes', 'Punch items', 'Review', 'Electrical'])
  assert.equal(visibleMarkups(markups, 1, new Set()).length, 2)
  assert.deepEqual(visibleMarkups(markups, 1, new Set(['Electrical'])).map(item => item.layer), ['Default'])
  assert.ok(validLayerName('Notes')); assert.ok(!validLayerName(' ')); assert.ok(!validLayerName('x'.repeat(61)))
})
