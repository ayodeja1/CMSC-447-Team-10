import { useState } from 'react'
import TicketDialog from './TicketDialog.jsx'
import { allowedTicketStatuses, canTicketAction, ticketStatuses } from './ticketPermissions.js'

export default function TicketDetails({ ticket, role, onAction, onClose }) {
  const [editing, setEditing] = useState(false)
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const statuses = allowedTicketStatuses(role, ticket.status)

  function addComment(event) {
    event.preventDefault()
    if (!comment.trim()) { setError('Enter a comment.'); return }
    onAction({ type: 'comment', id: ticket.id, text: comment })
    setComment(''); setError('')
  }

  return <aside className="ticket-details" aria-label="Ticket details">
    <div className="ticket-details-heading">
      <strong>Ticket {ticket.id} · Page {ticket.page}</strong>
      <button className="button secondary" onClick={onClose}>Close ticket details</button>
    </div>
    <h2>{ticket.title}</h2><p>{ticket.description || 'No description provided.'}</p>
    <div className="ticket-actions">
      <span className="ticket-status">Status: {ticketStatuses[ticket.status]}</span>
      {statuses.length > 0 && <label>Update ticket status
        <select aria-label="Update ticket status" value={ticket.status} onChange={event => onAction({ type: 'status', id: ticket.id, status: event.target.value })}>
          {statuses.map(status => <option key={status} value={status}>{ticketStatuses[status]}</option>)}
        </select>
      </label>}
      {canTicketAction(role, 'edit') && <button className="button secondary" onClick={() => setEditing(true)}>Edit ticket</button>}
    </div>
    <p className="ticket-permission-note">{role === 'viewer' ? 'Viewer: read-only access.' : role === 'admin' ? 'Admin: edit details, comment, and close or reopen tickets.' : 'Member: comment and update progress. Only an admin can edit details or close/reopen a closed ticket.'}</p>
    <h3>Comments</h3>
    {ticket.comments.length ? <ol className="ticket-comments">{ticket.comments.map(item => <li key={item.id}>
      <strong>{item.role === 'admin' ? 'Admin' : 'Member'} (preview)</strong><p>{item.text}</p>
    </li>)}</ol> : <p>No comments yet.</p>}
    {canTicketAction(role, 'comment') && <form className="ticket-comment-form" onSubmit={addComment}>
      <label htmlFor="ticket-comment">Add a comment</label>
      <textarea id="ticket-comment" rows={3} maxLength={2000} required value={comment} onChange={event => { setComment(event.target.value); setError('') }} />
      {error && <p role="alert">{error}</p>}
      <button className="button secondary" type="submit">Post comment</button>
    </form>}
    <small>Local preview · tickets and comments clear when the drawing is replaced or the tab reloads</small>
    {editing && canTicketAction(role, 'edit') && <TicketDialog ticket={ticket} page={ticket.page} onCancel={() => setEditing(false)}
      onCreate={details => { onAction({ type: 'edit', id: ticket.id, ...details }); setEditing(false) }} />}
  </aside>
}
