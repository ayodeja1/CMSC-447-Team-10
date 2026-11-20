import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { useCrumbs, useTheme } from '../layout/AppLayout.jsx'
import { roleLabels } from '../routing.js'
import { displayNameError, limits, newPasswordErrors } from '../validation.js'
import { Field, fieldProps, Notice, PageHeader } from '../ui.jsx'

export default function SettingsPage() {
  useCrumbs([{ label: 'Settings' }])
  const { me, setMe, signOut } = useAuth()
  const navigate = useNavigate()
  const [theme, setTheme] = useTheme()
  const [name, setName] = useState(me?.displayName || '')
  const [nameError, setNameError] = useState(null)
  const [nameNotice, setNameNotice] = useState({ kind: 'status', text: '' })
  const [passwords, setPasswords] = useState({ password: '', confirmPassword: '' })
  const [passwordErrors, setPasswordErrors] = useState({})
  const [passwordNotice, setPasswordNotice] = useState({ kind: 'status', text: '' })
  const [busy, setBusy] = useState('')

  async function saveName(event) {
    event.preventDefault()
    const problem = displayNameError(name)
    setNameError(problem); setNameNotice({ kind: 'status', text: '' })
    if (problem) return
    setBusy('name')
    try {
      const data = await api('/me', { method: 'PATCH', body: { displayName: name.trim() } })
      setMe(data.user); setName(data.user.displayName); setNameNotice({ kind: 'status', text: 'Display name saved.' })
    } catch (failure) { setNameNotice({ kind: 'error', text: failure.message }) }
    finally { setBusy('') }
  }

  async function savePassword(event) {
    event.preventDefault()
    const found = newPasswordErrors(passwords.password, passwords.confirmPassword)
    setPasswordErrors(found); setPasswordNotice({ kind: 'status', text: '' })
    if (Object.keys(found).length) return
    setBusy('password')
    try {
      await api('/me/password', { method: 'POST', body: { password: passwords.password } })
      setPasswords({ password: '', confirmPassword: '' }); setPasswordNotice({ kind: 'status', text: 'Password changed.' })
    } catch (failure) { setPasswordNotice({ kind: 'error', text: failure.message }) }
    finally { setBusy('') }
  }

  return <>
    <PageHeader eyebrow="ACCOUNT" title="Settings" description={`${me?.email} · ${roleLabels[me?.role] || 'Account'}`} />
    <div className="settings-grid">
      <section className="panel" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profile</h2>
        <p>Your display name appears on tickets, assignments and comments.</p>
        <form className="stack-form" onSubmit={saveName} noValidate>
          <Field id="settings-name" label="Display name" error={nameError}>
            <input {...fieldProps('settings-name', nameError)} autoComplete="name" maxLength={limits.displayName} value={name} disabled={busy === 'name'}
              onChange={event => { setName(event.target.value); setNameError(null) }} />
          </Field>
          <Field id="settings-email" label="Email" hint="Email changes are handled by an Admin.">
            <input id="settings-email" value={me?.email || ''} readOnly aria-readonly="true" />
          </Field>
          <Notice kind={nameNotice.kind}>{nameNotice.text}</Notice>
          <button className="button primary inline-button" disabled={busy === 'name'}>{busy === 'name' ? 'Saving…' : 'Save profile'}</button>
        </form>
      </section>
      <section className="panel" aria-labelledby="password-heading">
        <h2 id="password-heading">Change password</h2>
        <form className="stack-form" onSubmit={savePassword} noValidate>
          {[['password', 'New password'], ['confirmPassword', 'Confirm new password']].map(([key, label]) => <Field key={key} id={'settings-' + key} label={label} error={passwordErrors[key]} hint={key === 'password' ? '8 to 72 characters.' : undefined}>
            <input {...fieldProps('settings-' + key, passwordErrors[key])} type="password" autoComplete="new-password" maxLength={limits.passwordMax} value={passwords[key]} disabled={busy === 'password'}
              onChange={event => { const value = event.target.value; setPasswords(current => ({ ...current, [key]: value })); setPasswordErrors(current => ({ ...current, [key]: null })) }} />
          </Field>)}
          <Notice kind={passwordNotice.kind}>{passwordNotice.text}</Notice>
          <button className="button primary inline-button" disabled={busy === 'password'}>{busy === 'password' ? 'Saving…' : 'Change password'}</button>
        </form>
      </section>
      <section className="panel" aria-labelledby="session-heading">
        <h2 id="session-heading">Appearance and session</h2>
        <div className="field"><span className="field-label" id="theme-label">Theme</span>
          <div className="segmented" role="group" aria-labelledby="theme-label">
            {['light', 'dark'].map(value => <button key={value} className="button secondary" aria-pressed={theme === value} onClick={() => setTheme(value)}>{value === 'light' ? 'Light' : 'Dark'}</button>)}
          </div>
        </div>
        <button className="button secondary inline-button" onClick={async () => { await signOut(); navigate('/signin', { replace: true }) }}>Sign out</button>
      </section>
    </div>
  </>
}
