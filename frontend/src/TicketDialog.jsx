import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { limits, ticketErrors } from './validation.js'
import { Field, fieldProps } from './ui.jsx'

// S3 Place a Ticket / Edit ticket. With `projectId`, managers can also assign a
// project Contractor and a due date (DV-09, DV-10).
export default function TicketDialog({ page, onCreate, onCancel, ticket, projectId, assignable = true }) {
  const dialogRef = useRef(null)
  const [form, setForm] = useState({ title: ticket?.title || '', description: ticket?.description || '', assigneeId: ticket?.assigneeId || '', dueDate: ticket?.dueDate || '' })
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState('')
  const [saving, setSaving] = useState(false)
  const [contractors, setContractors] = useState(null)
  const showAssignment = Boolean(projectId) && assignable && !ticket

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    if (!showAssignment) return
    api('/projects/' + projectId + '/contractors').then(data => setContractors(data.contractors), () => setContractors([]))
  }, [projectId, showAssignment])

  const update = (key, value) => { setForm(current => ({ ...current, [key]: value })); setErrors(current => ({ ...current, [key]: null })); setFailure('') }

  async function submit(event) {
    event.preventDefault()
    const found = ticketErrors(form)
    setErrors(found)
    if (Object.keys(found).length || saving) return
    setSaving(true)
    try {
      const saved = await onCreate({ title: form.title.trim(), description: form.description.trim(), assigneeId: form.assigneeId || null, dueDate: form.dueDate || null })
      if (saved === false) setFailure('The ticket was not saved. Your entries are kept; fix the problem shown above and try again.')
    } catch (caught) { setFailure(caught.message || 'The ticket could not be saved. Please try again.') }
    finally { setSaving(false) }
  }

  return <dialog ref={dialogRef} className="ticket-dialog" aria-labelledby="ticket-dialog-heading" onCancel={event => { event.preventDefault(); if (!saving) onCancel() }}>
    <form onSubmit={submit} noValidate>
      <h2 id="ticket-dialog-heading">{ticket ? 'Edit ticket' : 'Place a ticket'}</h2>
      <p>{ticket ? 'Update the title and description' : 'Add details for the selected location'} on page {page}.</p>
      <Field id="ticket-title" label="Ticket title" error={errors.title}>
        <input {...fieldProps('ticket-title', errors.title)} disabled={saving} autoFocus maxLength={limits.title} value={form.title} onChange={event => update('title', event.target.value)} />
      </Field>
      <Field id="ticket-description" label="Description (optional)" error={errors.description}>
        <textarea {...fieldProps('ticket-description', errors.description)} disabled={saving} rows={4} maxLength={limits.description} value={form.description} onChange={event => update('description', event.target.value)} />
      </Field>
      {showAssignment && <div className="dialog-row">
        <Field id="ticket-assignee" label="Assignee (optional)">
          <select id="ticket-assignee" value={form.assigneeId} disabled={saving || contractors === null} onChange={event => update('assigneeId', event.target.value)}>
            <option value="">{contractors === null ? 'Loading contractors…' : 'Unassigned'}</option>
            {(contractors || []).map(person => <option key={person.id} value={person.id}>{person.displayName}</option>)}
          </select>
        </Field>
        <Field id="ticket-due" label="Due date (optional)" error={errors.dueDate}>
          <input {...fieldProps('ticket-due', errors.dueDate)} type="date" disabled={saving} value={form.dueDate} onChange={event => update('dueDate', event.target.value)} />
        </Field>
      </div>}
      {failure && <p className="ticket-form-error" role="alert">{failure}</p>}
      <div className="ticket-dialog-actions"><button type="button" disabled={saving} className="button secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" disabled={saving} className="button primary">{saving ? 'Saving…' : ticket ? 'Save ticket' : 'Create ticket'}</button></div>
    </form>
  </dialog>
}
