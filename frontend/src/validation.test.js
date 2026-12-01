import test from 'node:test'
import assert from 'node:assert/strict'
import { commentError, displayNameError, emailError, fileError, mediaKind, messages, newPasswordErrors, projectNameError, ticketErrors, validDate, formatBytes } from './validation.js'

const file = (name, type, size = 1000) => ({ name, type, size })

test('email and display name follow DV-01/DV-14/DV-15', () => {
  assert.equal(emailError('steve.smith@sites.com'), null)
  for (const bad of ['', 'no-at', 'x'.repeat(250) + '@b.co', null]) assert.equal(emailError(bad), messages.email)
  assert.equal(displayNameError('Pat Lee'), null)
  for (const bad of [' ', 'x'.repeat(81), 'Two\nLines']) assert.equal(displayNameError(bad), messages.displayName)
})

test('new passwords follow DV-16/DV-17', () => {
  assert.deepEqual(newPasswordErrors('long-enough', 'long-enough'), {})
  assert.deepEqual(newPasswordErrors('short', 'short'), { password: messages.newPassword })
  assert.deepEqual(newPasswordErrors('long-enough', 'other-one'), { confirmPassword: messages.passwordMatch })
})

test('ticket fields follow DV-07/DV-08/DV-10', () => {
  assert.deepEqual(ticketErrors({ title: 'Door', description: 'Hinge', dueDate: '2026-11-30' }), {})
  // DV-08: the description is optional.
  assert.deepEqual(ticketErrors({ title: 'Door', description: '' }), {})
  assert.deepEqual(ticketErrors({ title: 'Door' }), {})
  assert.equal(ticketErrors({ title: ' ', description: 'x' }).title, messages.title)
  assert.equal(ticketErrors({ title: 'x'.repeat(121), description: 'x' }).title, messages.titleLength)
  assert.equal(ticketErrors({ title: 'x', description: 'x'.repeat(4001) }).description, messages.descriptionLength)
  assert.equal(ticketErrors({ title: 'x', description: 'x', dueDate: '2026-02-30' }).dueDate, messages.dueDate)
  assert.ok(validDate('2028-02-29')); assert.ok(!validDate('11/30/2026'))
})

test('comments and project names follow DV-13/DV-21', () => {
  assert.equal(commentError('  '), messages.comment); assert.equal(commentError('ok'), null); assert.ok(commentError('x'.repeat(2001)))
  assert.equal(projectNameError(''), messages.projectName); assert.equal(projectNameError('x'.repeat(121)), messages.projectName); assert.equal(projectNameError('Harbor House'), null)
})

test('file checks follow DV-03/DV-18/DV-19 and reject wrong type or size', () => {
  assert.equal(fileError(file('a.pdf', 'application/pdf'), 'drawing'), null)
  assert.equal(fileError(file('a.gif', 'image/gif'), 'drawing'), messages.drawingFile)
  assert.equal(fileError(file('a.pdf', 'application/pdf', 51 * 1024 * 1024), 'drawing'), messages.drawingSize)
  assert.equal(fileError(file('a.pdf', 'application/pdf', 0), 'drawing'), messages.drawingSize)
  assert.equal(fileError(file('p.heic', ''), 'photo'), null)
  assert.equal(fileError(file('p.jpg', 'image/jpeg', 11 * 1024 * 1024), 'photo'), messages.photo)
  assert.equal(fileError(file('v.mov', 'video/quicktime', 99 * 1024 * 1024), 'video'), null)
  assert.equal(fileError(file('v.avi', 'video/x-msvideo'), 'video'), messages.video)
  assert.equal(mediaKind(file('v.mp4', '')), 'video'); assert.equal(mediaKind(file('p.png', 'image/png')), 'photo'); assert.equal(mediaKind(file('x.zip', 'application/zip')), null)
  assert.equal(fileError(file('notes.docx', ''), 'document'), null)
  assert.equal(formatBytes(2048), '2 KB')
})
