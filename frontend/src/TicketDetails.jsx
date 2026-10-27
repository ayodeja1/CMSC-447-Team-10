import { useState } from 'react'
import TicketDialog from './TicketDialog.jsx'
import { allowedTicketStatuses, canTicketAction, ticketStatuses, storageTicketStatuses } from './ticketPermissions.js'

export default function TicketDetails({ ticket, role, onAction, onClose, preview = true, busy = false }) {
  const [editing, setEditing] = useState(false)
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [posting, setPosting] = useState(false)
  const statusLabels = preview ? ticketStatuses : storageTicketStatuses
  const statuses = allowedTicketStatuses(role, ticket.status)

  async function addComment(event) {
    event.preventDefault()
    if (!comment.trim()) { setError('Enter a comment.'); return }
    if (posting || busy) return
    setPosting(true)
    try {
      if (await onAction({ type: 'comment', id: ticket.id, text: comment })) { setComment(''); setError('') }
    } finally { setPosting(false) }
  }

  return <aside className="ticket-details" aria-label="Ticket details">
    <div className="ticket-details-heading">
      <strong>Ticket {ticket.number || ticket.id} · Page {ticket.page}</strong>
      <button className="button secondary" onClick={onClose}>Close ticket details</button>
    </div>
    <h2>{ticket.title}</h2><p>{ticket.description || 'No description provided.'}</p>
    <div className="ticket-actions">
      <span className="ticket-status">Status: {statusLabels[ticket.status]}</span>
      {statuses.length > 0 && <label>Update ticket status
        <select disabled={busy || posting} aria-label="Update ticket status" value={ticket.status} onChange={event => onAction({ type: 'status', id: ticket.id, status: event.target.value })}>
          {statuses.map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}
        </select>
      </label>}
      {canTicketAction(role, 'edit') && <button className="button secondary" disabled={busy || posting} onClick={() => setEditing(true)}>Edit ticket</button>}
    </div>
    <p className="ticket-permission-note">{role === 'viewer' ? 'Viewer: read-only access.' : role === 'admin' || role === 'project_manager' ? 'Project Manager/Admin: edit details, comment, and complete or reopen tickets.' : role === 'contractor' ? 'Contractor: comment and update progress on tickets assigned to you. A manager reviews completed work.' : 'Member: comment and update progress. Only an admin can edit details or close/reopen a closed ticket.'}</p>
    <h3>Comments</h3>
    {ticket.comments.length ? <ol className="ticket-comments">{ticket.comments.map(item => <li key={item.id}>
      <strong>{preview ? (item.role === 'admin' ? 'Admin' : 'Member') + ' (preview)' : item.authorLabel || 'Project participant'}</strong><p>{item.text}</p>
    </li>)}</ol> : <p>No comments yet.</p>}
    {canTicketAction(role, 'comment') && <form className="ticket-comment-form" onSubmit={addComment}>
      <label htmlFor="ticket-comment">Add a comment</label>
      <textarea disabled={busy || posting} id="ticket-comment" rows={3} maxLength={2000} required value={comment} onChange={event => { setComment(event.target.value); setError('') }} />
      {error && <p role="alert">{error}</p>}
      <button className="button secondary" type="submit" disabled={busy || posting}>Post comment</button>
    </form>}
    <small>{preview ? 'Local preview · tickets and comments clear when the drawing is replaced or the tab reloads' : 'Account ticket · saved changes come from the server'}</small>
    {editing && canTicketAction(role, 'edit') && <TicketDialog account={!preview} ticket={ticket} page={ticket.page} onCancel={() => setEditing(false)}
      onCreate={async details => { const saved = await onAction({ type: 'edit', id: ticket.id, ...details }); if (saved) setEditing(false); return saved }} />}
  </aside>
}
