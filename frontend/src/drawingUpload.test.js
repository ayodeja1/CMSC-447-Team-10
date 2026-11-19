import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_DRAWING_BYTES, validateDrawingFile } from './drawingUpload.js'

const file = (name, type, size = 1200) => ({ name, type, size })

test('accepts supported PDF and common browser-viewable images', () => {
  for (const [name, type] of [
    ['level.pdf', 'application/pdf'], ['scan.png', 'image/png'],
    ['photo.jpg', 'image/jpeg'], ['photo.JPEG', 'image/jpeg'],
    ['plan.webp', 'image/webp'], ['animation.gif', 'image/gif'],
  ]) assert.equal(validateDrawingFile(file(name, type)).valid, true, name)
})

test('accepts a valid extension when some browsers omit the MIME type', () => {
  assert.equal(validateDrawingFile(file('Plan.PDF', '')).valid, true)
})

test('rejects unsupported and potentially scriptable file types', () => {
  for (const item of [
    file('plan.txt', 'text/plain'),
    file('plan.svg', 'image/svg+xml'),
    file('hidden.html', 'text/html'),
    file('fake.png', 'application/javascript'),
    file('pdf.exe', 'application/pdf'),
    file('picture.jpg', 'image/png'),
  ]) {
    const result = validateDrawingFile(item)
    assert.equal(result.valid, false, item.name)
    assert.match(result.error, /current drawing stays open/i)
  }
})

test('rejects oversized files and allows the documented 50 MiB boundary', () => {
  assert.equal(validateDrawingFile(file('ok.pdf', 'application/pdf', MAX_DRAWING_BYTES)).valid, true)
  const result = validateDrawingFile(file('huge.pdf', 'application/pdf', MAX_DRAWING_BYTES + 1))
  assert.equal(result.valid, false)
  assert.match(result.error, /50 MB limit/)
})

test('rejects empty or malformed files without throwing', () => {
  for (const item of [null, {}, file('zero.png', 'image/png', 0), file('no-size.pdf', 'application/pdf', NaN), file('negative.pdf', 'application/pdf', -10)]) {
    const result = validateDrawingFile(item)
    assert.equal(result.valid, false)
    assert.match(result.error, /current drawing stays open/i)
  }
})
