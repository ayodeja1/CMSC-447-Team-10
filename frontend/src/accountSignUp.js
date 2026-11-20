import { ApiError } from './api.js'
import { displayNameError, emailError, limits, newPasswordErrors } from './validation.js'

export const signUpLimits = { displayName: limits.displayName, email: limits.email, passwordMin: limits.passwordMin, passwordMax: limits.passwordMax }
export const statusPollMs = 15000

export function validateSignUp({ displayName, email, password, confirmPassword } = {}) {
  const errors = {}
  const name = displayNameError(displayName)
  if (name) errors.displayName = name
  const address = emailError(email)
  if (address) errors.email = address
  return { ...errors, ...newPasswordErrors(password, confirmPassword) }
}

// Only the fields the API accepts; confirmPassword never leaves the browser.
export function signUpPayload({ displayName, email, password }) {
  return { displayName: displayName.trim(), email: email.trim().toLowerCase(), password }
}

export function readSignUp(data) {
  if (data?.created !== true || typeof data.confirmationRequired !== 'boolean' || typeof data.signedIn !== 'boolean' ||
    (data.confirmationRequired && data.signedIn)) throw new ApiError('Invalid sign-up response')
  return { confirmationRequired: data.confirmationRequired, signedIn: data.signedIn }
}
