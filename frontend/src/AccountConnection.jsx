import { useEffect, useState } from 'react'
import { accountRoleLabels } from './ticketPermissions.js'
import { soleRevisionToLoad } from './ticketApi.js'

export default function AccountConnection({ account, hasFile, onModeChange, onRevisionChange }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showMembers, setShowMembers] = useState(false)
  async function signIn(event) {
    event.preventDefault()
    const supplied = password
    setPassword('')
    await account.signIn(email, supplied)
  }
  useEffect(() => {
    const revision = soleRevisionToLoad(account.revisions, {
      hasFile, user: account.user, revisionId: account.revisionId,
      loading: account.loading, busy: account.busy, authBusy: account.authBusy,
    })
    if (revision) onRevisionChange(revision)
  }, [account.authBusy, account.busy, account.loading, account.revisionId, account.revisions, account.user, hasFile, onRevisionChange])
  return <section className="account-connection" aria-label="Ticket connection">
    <div className="connection-modes" role="group" aria-label="Ticket mode">
      <button className="button secondary" disabled={account.authBusy} aria-pressed={account.mode === 'preview'} onClick={() => { setPassword(''); onModeChange('preview') }}>Local preview</button>
      <button className="button secondary" disabled={account.authBusy} aria-pressed={account.mode === 'account'} onClick={() => { setPassword(''); onModeChange('account') }}>Account tickets</button>
    </div>
    {account.mode === 'preview' ? <p>Preview tickets stay in this tab. Switch to Account tickets to use your assigned drawing access and saved tickets.</p> : <>
      {account.loading && <p role="status">Checking account access…</p>}
      {!account.user ? <form className="account-sign-in" onSubmit={signIn}>
        <label>Email<input aria-label="Account email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} disabled={account.busy || account.authBusy || account.loading} /></label>
        <label>Password<input aria-label="Account password" type="password" autoComplete="current-password" required maxLength={1024} value={password} onChange={event => setPassword(event.target.value)} disabled={account.busy || account.authBusy || account.loading} /></label>
        <button className="button primary" disabled={account.busy || account.authBusy || account.loading}>{account.authBusy ? 'Signing in…' : 'Sign in'}</button>
      </form> : <>
        <div className="connection-actions"><span>Signed in · drawing access follows project membership</span>
          <button className="button secondary" disabled={account.busy || account.authBusy || account.loading} onClick={account.refreshSession}>Refresh account access</button>
          <button className="button secondary" disabled={account.busy || account.authBusy} onClick={account.signOut}>Sign out</button>
        </div>
        {!hasFile ? <p>Upload your local drawing, then select the saved drawing it belongs to. The drawing file stays on this device.</p> :
          <label className="drawing-access-label">Saved drawing
            <select aria-label="Saved drawing" disabled={account.loading || account.busy} value={account.revisionId} onChange={event => onRevisionChange(event.target.value)}>
              <option value="">Choose the drawing this file belongs to</option>
              {account.revisions.map((revision, index) => <option key={revision.id} value={revision.id}>{revision.label} · {accountRoleLabels[revision.role]} · {index + 1}</option>)}
            </select>
          </label>}
        {account.revisionId && <button className="button secondary" disabled={account.busy || account.authBusy || account.loading} onClick={() => onRevisionChange(account.revisionId)}>Reload drawing tickets</button>}
        {!account.revisions.length && <p>No drawings are assigned to this account. An administrator must grant drawing access.</p>}
        {account.role && <p role="status">Account ticket role: {accountRoleLabels[account.role]}. Every save is checked by the server.</p>}
        {account.role === 'admin' && account.revisionId && <div className="member-management">
          <button className="button secondary" disabled={account.busy} onClick={async () => { if (!showMembers) await account.loadMembers(); setShowMembers(value => !value) }}>{showMembers ? 'Hide plan members' : 'Manage plan members'}</button>
          {showMembers && <ul aria-label="Plan members">{account.members.map(member => <li key={member.id}><span>{member.label} · {member.role}</span>{member.id !== account.user.id && <button className="button secondary" disabled={account.busy} onClick={() => { if (window.confirm(`Remove ${member.label} from this plan?`)) void account.removeMember(member.id) }}>Remove</button>}</li>)}</ul>}
        </div>}
      </>}
      {account.error && <p className="connection-error" role="alert">{account.error}</p>}
      <p>Account tickets never fall back to local saves when the service is unavailable. Markups remain local.</p>
    </>}
  </section>
}
