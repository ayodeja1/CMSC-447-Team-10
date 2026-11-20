// Supabase password-recovery links return to /reset-password with the result in
// the URL fragment: #access_token=…&type=recovery, or #error=…&error_description=….
export function parseRecoveryHash(hash) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''))
  if (params.get('error') || params.get('error_code')) {
    const code = params.get('error_code') || params.get('error')
    return { error: code === 'otp_expired' ? 'This reset link has expired. Request a new one.' : 'This reset link is invalid. Request a new one.' }
  }
  const token = params.get('access_token')
  if (!token || params.get('type') !== 'recovery' || !/^[A-Za-z0-9._-]{20,4096}$/.test(token)) return { error: 'Open the reset link from your email to choose a new password.' }
  return { token }
}
