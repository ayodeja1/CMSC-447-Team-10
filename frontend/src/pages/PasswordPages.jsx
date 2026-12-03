import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { parseRecoveryHash } from '../recovery.js'
import { emailError, limits, newPasswordErrors } from '../validation.js'
import { Field, fieldProps, Notice } from '../ui.jsx'
import AuthLayout from './AuthLayout.jsx'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState(null)
  const [failure, setFailure] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const problem = emailError(email)
    setError(problem); setFailure('')
    if (problem) return
    setBusy(true)
    try { await api('/password/forgot', { method: 'POST', body: { email: email.trim() } }); setSent(true) }
    catch (caught) { setFailure(caught.message) }
    finally { setBusy(false) }
  }

  if (sent) return <AuthLayout title="Check your email">
    <p role="status">If an account exists for <strong>{email.trim()}</strong>, we sent a link to reset its password. The link expires after a short time.</p>
    <Link className="button primary inline-button" to="/signin">Back to sign in</Link>
  </AuthLayout>

  return <AuthLayout title="Reset your password">
    <p>Enter the email for your SiteSync account and we will send you a reset link.</p>
    <form className="auth-form" onSubmit={submit} noValidate>
      <Field id="forgot-email" label="Email" error={error}>
        <input {...fieldProps('forgot-email', error)} type="email" autoComplete="email" maxLength={limits.email} value={email} disabled={busy}
          onChange={event => { setEmail(event.target.value); setError(null) }} />
      </Field>
      <Notice kind="error">{failure}</Notice>
      <div className="form-actions"><Link to="/signin">Back to sign in</Link>
        <button className="button primary" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button></div>
    </form>
  </AuthLayout>
}

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const [link] = useState(() => parseRecoveryHash(window.location.hash))
  const [form, setForm] = useState({ password: '', confirmPassword: '' })
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  // Remove the token from the address bar and history as soon as it is read.
  useEffect(() => { if (window.location.hash) window.history.replaceState(null, '', window.location.pathname) }, [])

  async function submit(event) {
    event.preventDefault()
    const found = newPasswordErrors(form.password, form.confirmPassword)
    setErrors(found); setFailure('')
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      await api('/password/reset', { method: 'POST', body: { accessToken: link.token, password: form.password } })
      setForm({ password: '', confirmPassword: '' }); setDone(true)
    } catch (caught) { setFailure(caught.message) }
    finally { setBusy(false) }
  }

  if (link.error) return <AuthLayout title="Reset link problem">
    <p role="alert" className="connection-error">{link.error}</p>
    <Link className="button primary inline-button" to="/forgot-password">Request a new link</Link>
  </AuthLayout>

  if (done) return <AuthLayout title="Password updated">
    <p role="status">Your password was changed. Sign in with your new password.</p>
    <button className="button primary" onClick={() => navigate('/signin', { replace: true })}>Go to sign in</button>
  </AuthLayout>

  return <AuthLayout title="Choose a new password">
    <form className="auth-form" onSubmit={submit} noValidate>
      {[['password', 'New password'], ['confirmPassword', 'Confirm new password']].map(([key, label]) => <Field key={key} id={'reset-' + key} label={label} error={errors[key]} hint={key === 'password' ? '8 to 72 characters.' : undefined}>
        <input {...fieldProps('reset-' + key, errors[key])} type="password" autoComplete="new-password" maxLength={limits.passwordMax} value={form[key]} disabled={busy}
          onChange={event => { const value = event.target.value; setForm(current => ({ ...current, [key]: value })); setErrors(current => ({ ...current, [key]: null })) }} />
      </Field>)}
      <Notice kind="error">{failure}</Notice>
      <button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
    </form>
  </AuthLayout>
}
