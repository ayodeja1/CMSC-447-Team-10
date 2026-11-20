import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { api } from './api.js'
import { guardFor } from './routing.js'
import { Loading } from './ui.jsx'
import ForbiddenPage from './pages/ForbiddenPage.jsx'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [me, setMe] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Returns the current user (or null when signed out).
  const refresh = useCallback(async () => {
    try {
      const data = await api('/me')
      setMe(data.user); setError(''); return data.user
    } catch (failure) {
      setMe(null)
      if (failure.status !== 401) setError(failure.message)
      return null
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const signIn = useCallback(async (email, password) => {
    await api('/session', { method: 'POST', body: { email, password } })
    return refresh()
  }, [refresh])

  const signOut = useCallback(async () => {
    try { await api('/session', { method: 'DELETE' }) } finally { setMe(null) }
  }, [])

  const value = useMemo(() => ({ me, loading, error, refresh, signIn, signOut, setMe }), [me, loading, error, refresh, signIn, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() { return useContext(AuthContext) }

// Route guard: signed-out users go to /signin, waiting users to /pending,
// and users without one of `roles` see the 403 page.
export function RequireAuth({ roles = null, children }) {
  const { me, loading, error } = useAuth()
  const location = useLocation()
  if (loading) return <div className="auth-page"><Loading label="Checking your account…" /></div>
  if (!me && error) return <div className="auth-page"><div className="auth-card"><h1>SiteSync is unavailable</h1><p role="alert" className="connection-error">{error}</p><button className="button primary" onClick={() => window.location.reload()}>Try again</button></div></div>
  const decision = guardFor(me, roles)
  if (decision === 'forbidden') return <ForbiddenPage />
  if (decision) return <Navigate to={decision} replace state={{ from: location.pathname }} />
  return children
}
