import { useEffect, useRef, useState } from 'react'

export default function TicketDialog({ page, onCreate, onCancel, ticket, account = false }) {
  const dialogRef = useRef(null)
  const [title, setTitle] = useState(ticket?.title || '')
  const [description, setDescription] = useState(ticket?.description || '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (!title.trim()) { setError('Enter a ticket title.'); return }
    if (saving) return
    setError(''); setSaving(true)
    try {
      const saved = await onCreate({ title: title.trim(), description: description.trim() })
      if (saved === false) setError('The ticket could not be saved. Check account access and try again.')
    } catch { setError('The ticket could not be saved. Please try again.') }
    finally { setSaving(false) }
  }

  return <dialog ref={dialogRef} className="ticket-dialog" aria-labelledby="new-ticket-heading" onCancel={event => { if (saving) event.preventDefault(); else onCancel() }}>
    <form onSubmit={submit}>
      <h2 id="new-ticket-heading">{ticket ? 'Edit ticket' : 'Place a ticket'}</h2>
      <p>{ticket ? 'Update details' : 'Add details for the selected location'} on page {page}.</p>
      <label htmlFor="ticket-title">Ticket title</label>
      <input id="ticket-title" disabled={saving} autoFocus required maxLength={account ? 120 : 150} value={title} onChange={event => { setTitle(event.target.value); setError('') }} />
      <label htmlFor="ticket-description">{account ? 'Description' : 'Description (optional)'}</label>
      <textarea id="ticket-description" disabled={saving} rows={4} required={account} maxLength={account ? 4000 : 2000} value={description} onChange={event => setDescription(event.target.value)} />
      {error && <p className="ticket-form-error" role="alert">{error}</p>}
      <div className="ticket-dialog-actions"><button type="button" disabled={saving} className="button secondary" onClick={onCancel}>Cancel</button><button type="submit" disabled={saving} className="button primary">{saving ? 'Saving…' : ticket ? 'Save ticket' : 'Create ticket'}</button></div>
    </form>
  </dialog>
}
