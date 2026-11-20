import test from 'node:test'
import assert from 'node:assert/strict'
import { validateSignUp, signUpPayload, readSignUp } from './accountSignUp.js'
import { ApiError } from './api.js'
import { messages } from './validation.js'

const valid = { displayName: 'Pat Lee', email: 'pat@example.test', password: 'long-enough-pw', confirmPassword: 'long-enough-pw' }

test('valid sign-up details produce no errors, including limit edges', () => {
  assert.deepEqual(validateSignUp(valid), {})
  assert.deepEqual(validateSignUp({ ...valid, email: 'steve.smith@sites.com' }), {})
  assert.deepEqual(validateSignUp({ ...valid, displayName: 'x'.repeat(80), password: 'x'.repeat(72), confirmPassword: 'x'.repeat(72) }), {})
})

test('each invalid field reports the UI document message', () => {
  for (const [extra, field, message] of [
    [{ displayName: '   ' }, 'displayName', messages.displayName], [{ displayName: 'x'.repeat(81) }, 'displayName', messages.displayName],
    [{ email: 'no-at-sign' }, 'email', messages.email],
    [{ password: 'short12', confirmPassword: 'short12' }, 'password', messages.newPassword],
    [{ confirmPassword: 'different-pw' }, 'confirmPassword', messages.passwordMatch],
  ]) assert.deepEqual(validateSignUp({ ...valid, ...extra }), { [field]: message }, JSON.stringify(extra))
})

test('payload is normalized and never includes the confirmation password', () => {
  assert.deepEqual(signUpPayload({ ...valid, displayName: '  Pat Lee ', email: ' Pat@Example.TEST ' }),
    { displayName: 'Pat Lee', email: 'pat@example.test', password: 'long-enough-pw' })
})

test('sign-up responses distinguish email confirmation from a signed-in wait', () => {
  assert.deepEqual(readSignUp({ created: true, confirmationRequired: true, signedIn: false }), { confirmationRequired: true, signedIn: false })
  assert.deepEqual(readSignUp({ created: true, confirmationRequired: false, signedIn: true }), { confirmationRequired: false, signedIn: true })
  for (const bad of [null, {}, { created: true, confirmationRequired: true, signedIn: true }]) assert.throws(() => readSignUp(bad), ApiError)
})
