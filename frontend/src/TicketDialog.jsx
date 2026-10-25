import { useEffect, useRef, useState } from 'react'

export default function TicketDialog({ page, onCreate, onCancel, ticket }) {
  const dialogRef = useRef(null)
  const [title, setTitle] = useState(ticket?.title || '')
  const [description, setDescription] = useState(ticket?.description || '')
  const [error, setError] = useState('')

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  function submit(event) {
    event.preventDefault()
    if (!title.trim()) { setError('Enter a ticket title.'); return }
    onCreate({ title: title.trim(), description: description.trim() })
  }

  return <dialog ref={dialogRef} className="ticket-dialog" aria-labelledby="new-ticket-heading" onCancel={onCancel}>
    <form onSubmit={submit}>
      <h2 id="new-ticket-heading">{ticket ? 'Edit ticket' : 'Place a ticket'}</h2>
      <p>{ticket ? 'Update details' : 'Add details for the selected location'} on page {page}.</p>
      <label htmlFor="ticket-title">Ticket title</label>
      <input id="ticket-title" autoFocus required maxLength={150} value={title} onChange={event => { setTitle(event.target.value); setError('') }} />
      <label htmlFor="ticket-description">Description (optional)</label>
      <textarea id="ticket-description" rows={4} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} />
      {error && <p className="ticket-form-error" role="alert">{error}</p>}
      <div className="ticket-dialog-actions"><button type="button" className="button secondary" onClick={onCancel}>Cancel</button><button type="submit" className="button primary">{ticket ? 'Save ticket' : 'Create ticket'}</button></div>
    </form>
  </dialog>
}
