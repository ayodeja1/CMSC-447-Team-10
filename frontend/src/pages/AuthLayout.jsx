import { useEffect } from 'react'
import { Layers3 } from 'lucide-react'
import { useTheme } from '../layout/AppLayout.jsx'

// Centered card used by sign-in, sign-up, password and pending pages.
export default function AuthLayout({ title, children, eyebrow = 'ACCOUNT' }) {
  useTheme()
  useEffect(() => { document.title = title + ' · SiteSync' }, [title])
  return <main className="auth-page">
    <section className="auth-card" aria-labelledby="auth-title">
      <div className="brand"><div className="brand-mark"><Layers3 size={19} /></div><span>SiteSync</span></div>
      <div className="eyebrow">{eyebrow}</div>
      <h1 id="auth-title">{title}</h1>
      {children}
    </section>
  </main>
}
