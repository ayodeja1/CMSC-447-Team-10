import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRecoveryHash } from './recovery.js'

const token = 'eyJhbGciOiJIUzI1NiJ9.payload-part.signature'

test('recovery links yield the access token', () => {
  assert.deepEqual(parseRecoveryHash('#access_token=' + token + '&refresh_token=r&type=recovery&expires_in=3600'), { token })
})

test('expired, invalid or missing links explain what to do', () => {
  assert.match(parseRecoveryHash('#error=access_denied&error_code=otp_expired&error_description=x').error, /expired/)
  assert.match(parseRecoveryHash('#error=server_error').error, /invalid/)
  assert.match(parseRecoveryHash('').error, /reset link/)
  assert.match(parseRecoveryHash('#access_token=' + token + '&type=signup').error, /reset link/)
  assert.match(parseRecoveryHash('#access_token=bad<token>&type=recovery').error, /reset link/)
})
