import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth.jsx'
import { homeFor } from '../routing.js'
import { emailError, messages } from '../validation.js'
import { Field, fieldProps, Notice } from '../ui.jsx'
import AuthLayout from './AuthLayout.jsx'

export default function SignInPage() {
  const { me, loading, signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!loading && me) return <Navigate to={homeFor(me)} replace />

  async function submit(event) {
    event.preventDefault()
    const found = {}
    if (emailError(email)) found.email = messages.email
    if (!password) found.password = messages.password
    setErrors(found); setError('')
    if (Object.keys(found).length) return
    const supplied = password
    setPassword(''); setBusy(true)
    try {
      const user = await signIn(email.trim(), supplied)
      const from = location.state?.from
      navigate(user && user.status === 'active' && from && from !== '/signin' ? from : homeFor(user), { replace: true })
    } catch (failure) { setError(failure.status === 401 ? 'Incorrect email or password.' : failure.message) }
    finally { setBusy(false) }
  }

  return <AuthLayout title="Sign in to SiteSync">
    <p>Use the account an Admin approved for your projects.</p>
    <form className="auth-form" onSubmit={submit} noValidate>
      <Field id="signin-email" label="Email" error={errors.email}>
        <input {...fieldProps('signin-email', errors.email)} type="email" autoComplete="username" maxLength={254} value={email} disabled={busy}
          onChange={event => { setEmail(event.target.value); setErrors(current => ({ ...current, email: null })) }} />
      </Field>
      <Field id="signin-password" label="Password" error={errors.password}>
        <input {...fieldProps('signin-password', errors.password)} type="password" autoComplete="current-password" maxLength={1024} value={password} disabled={busy}
          onChange={event => { setPassword(event.target.value); setErrors(current => ({ ...current, password: null })) }} />
      </Field>
      <Notice kind="error">{error}</Notice>
      <button className="button primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    <p className="auth-links"><Link to="/forgot-password">Forgot your password?</Link> · New to SiteSync? <Link to="/signup">Create an account</Link></p>
  </AuthLayout>
}
