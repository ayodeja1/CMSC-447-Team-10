import test from 'node:test'
import assert from 'node:assert/strict'
import { drawingPoint, loadMarkups, markupReducer, markupStorageKey, saveMarkups, strokePath } from './markup.js'

const stroke = { points: [{ x: 0.2, y: 0.3 }, { x: 0.4, y: 0.5 }] }
const dispatch = (state, type, page = 1) => markupReducer(state, { type, page, stroke })

test('undo and redo are isolated to their PDF page', () => {
  let state = dispatch({}, 'add', 1)
  state = dispatch(state, 'add', 2)
  state = dispatch(state, 'undo', 1)
  assert.equal(state[1].present.length, 0)
  assert.equal(state[2].present.length, 1)
  state = dispatch(state, 'redo', 1)
  assert.deepEqual(state[1].present, [stroke])
})

test('clear is undoable and redoable without losing markups', () => {
  let state = dispatch({}, 'add')
  state = dispatch(state, 'add')
  state = dispatch(state, 'clear')
  assert.equal(state[1].present.length, 0)
  state = dispatch(state, 'undo')
  assert.equal(state[1].present.length, 2)
  state = dispatch(state, 'redo')
  assert.equal(state[1].present.length, 0)
})

test('new drawing resets all pages and a new edit discards redo history', () => {
  let state = dispatch({}, 'add')
  state = dispatch(state, 'undo')
  state = dispatch(state, 'add')
  assert.equal(state[1].future.length, 0)
  assert.deepEqual(dispatch(state, 'reset'), {})
})

test('empty undo, redo and clear preserve state', () => {
  const state = {}
  for (const action of ['undo', 'redo', 'clear']) assert.equal(dispatch(state, action), state)
})

test('coordinates remain anchored when drawing is panned, zoomed or resized', () => {
  assert.deepEqual(drawingPoint(150, 100, { left: 100, top: 50, width: 200, height: 100 }), { x: 0.25, y: 0.5 })
  assert.deepEqual(drawingPoint(400, 300, { left: 300, top: 200, width: 400, height: 200 }), { x: 0.25, y: 0.5 })
  assert.deepEqual(drawingPoint(25, 25, { left: 0, top: 0, width: 100, height: 50 }), { x: 0.25, y: 0.5 })
  assert.deepEqual(drawingPoint(-10, 999, { left: 0, top: 0, width: 100, height: 50 }), { x: 0, y: 1 })
  assert.equal(drawingPoint(0, 0, { left: 0, top: 0, width: 0, height: 0 }), null)
})

test('a single click produces a visible round-cap path', () => {
  assert.equal(strokePath([{ x: 0.2, y: 0.3 }]), 'M 0.2 0.3 L 0.2 0.3')
  assert.equal(strokePath([]), '')
})

test('markups save and load by drawing without persisting undo history', () => {
  const values = new Map()
  const storage = { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
  const key = markupStorageKey({ name: 'plan.pdf', size: 100, lastModified: 2, type: 'application/pdf' })
  const state = dispatch({}, 'add', 2)
  assert.equal(saveMarkups(storage, key, state), true)
  assert.deepEqual(loadMarkups(storage, key), { 2: { past: [], present: [stroke], future: [] } })
  assert.deepEqual(loadMarkups(storage, 'missing'), {})
  values.set('bad', '{'); assert.deepEqual(loadMarkups(storage, 'bad'), {})
})
