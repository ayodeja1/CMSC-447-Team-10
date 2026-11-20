import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { homeFor } from '../routing.js'
import { readSignUp, signUpLimits, signUpPayload, validateSignUp } from '../accountSignUp.js'
import { Field, fieldProps, Notice } from '../ui.jsx'
import AuthLayout from './AuthLayout.jsx'

const emptyForm = { displayName: '', email: '', password: '', confirmPassword: '' }
const fields = [
  ['email', 'Email', 'email', 'email', signUpLimits.email],
  ['displayName', 'Display name', 'text', 'name', signUpLimits.displayName],
  ['password', 'Password', 'password', 'new-password', signUpLimits.passwordMax],
  ['confirmPassword', 'Confirm password', 'password', 'new-password', signUpLimits.passwordMax],
]

// S7 Sign Up. New accounts wait as Pending (see /pending) until an Admin approves them.
export default function SignUpPage() {
  const { me, loading, refresh } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmEmail, setConfirmEmail] = useState('')

  if (!loading && me) return <Navigate to={homeFor(me)} replace />

  function update(field, value) {
    setForm(current => ({ ...current, [field]: value }))
    if (errors[field]) setErrors(current => ({ ...current, [field]: undefined }))
  }

  async function submit(event) {
    event.preventDefault()
    const found = validateSignUp(form)
    setErrors(found); setError('')
    if (Object.keys(found).length) return
    const details = form
    setForm(current => ({ ...current, password: '', confirmPassword: '' }))
    setBusy(true)
    try {
      const result = readSignUp(await api('/signup', { method: 'POST', body: signUpPayload(details) }))
      setForm(emptyForm)
      if (result.signedIn) { await refresh(); navigate('/pending', { replace: true }) }
      else setConfirmEmail(details.email.trim().toLowerCase())
    } catch (failure) {
      if (failure.status === 409) setErrors({ email: 'An account with this email already exists.' })
      else setError(failure.message)
    } finally { setBusy(false) }
  }

  if (confirmEmail) return <AuthLayout title="Confirm your email">
    <p role="status">We sent a confirmation link to <strong>{confirmEmail}</strong>. Open it, then sign in. Your account waits as Pending until an Admin approves it.</p>
    <Link className="button primary inline-button" to="/signin">Go to sign in</Link>
  </AuthLayout>

  return <AuthLayout title="Create your SiteSync account" eyebrow="ACCOUNT TICKETS">
    <p>After you verify your email, an Admin assigns your role and project access.</p>
    <form className="auth-form" onSubmit={submit} aria-label="Create account" noValidate>
      {fields.map(([key, label, type, auto, max]) => <Field key={key} id={'signup-' + key} label={label} error={errors[key]}
        hint={key === 'password' ? '8 to 72 characters.' : undefined}>
        <input {...fieldProps('signup-' + key, errors[key])} type={type} autoComplete={auto} maxLength={max} value={form[key]}
          onChange={event => update(key, event.target.value)} disabled={busy} />
      </Field>)}
      <Notice kind="error">{error}</Notice>
      <div className="form-actions"><Link to="/signin">Back to sign in</Link>
        <button className="button primary" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button></div>
    </form>
  </AuthLayout>
}
