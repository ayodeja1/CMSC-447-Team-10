import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth.jsx'
import { homeFor } from '../routing.js'
import { statusPollMs } from '../accountSignUp.js'
import { Loading, Notice } from '../ui.jsx'
import AuthLayout from './AuthLayout.jsx'

const copy = {
  pending: ['Waiting for approval', 'Your account is waiting for an Admin to approve access. This page checks automatically and opens SiteSync as soon as you are approved.'],
  denied: ['Access denied', 'Your access request was denied. Contact an Admin if this is a mistake.'],
  inactive: ['Account inactive', 'This account has been deactivated. Contact an Admin.'],
  unprovisioned: ['Access not available', 'This account is not set up for SiteSync access. Contact an Admin.'],
}

// Shown to signed-in accounts without an approved role. Polls until approved.
export default function PendingPage() {
  const { me, loading, refresh, signOut } = useAuth()
  const navigate = useNavigate()
  const [checkedAt, setCheckedAt] = useState(null)
  const [busy, setBusy] = useState(false)

  const check = useCallback(async () => {
    const user = await refresh()
    setCheckedAt(new Date())
    if (user?.status === 'active') navigate(homeFor(user), { replace: true })
  }, [refresh, navigate])

  useEffect(() => {
    if (me?.status !== 'pending') return undefined
    const timer = window.setInterval(check, statusPollMs)
    const visible = () => { if (document.visibilityState === 'visible') void check() }
    document.addEventListener('visibilitychange', visible)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', visible) }
  }, [me?.status, check])

  if (loading) return <AuthLayout title="Checking your account"><Loading /></AuthLayout>
  if (!me) return <Navigate to="/signin" replace />
  if (me.status === 'active') return <Navigate to={homeFor(me)} replace />
  const [title, text] = copy[me.status] || copy.unprovisioned

  return <AuthLayout title={title}>
    <p role={me.status === 'pending' ? 'status' : 'alert'} className={me.status === 'pending' ? 'signup-waiting' : ''}>
      {me.status === 'pending' && <span className="pulse-dot" aria-hidden="true" />}{text}
    </p>
    <p className="form-hint">Signed in as {me.email}.{checkedAt && ` Last checked ${checkedAt.toLocaleTimeString()}.`}</p>
    <Notice />
    <div className="connection-actions">
      <button className="button primary" disabled={busy} onClick={async () => { setBusy(true); try { await check() } finally { setBusy(false) } }}>Check now</button>
      <button className="button secondary" onClick={async () => { await signOut(); navigate('/signin', { replace: true }) }}>Sign out</button>
    </div>
    <p className="auth-links">An Admin approves new accounts and assigns a role. You can close this page; signing in again brings you back here until you are approved. <Link to="/signin">Use a different account</Link></p>
  </AuthLayout>
}
