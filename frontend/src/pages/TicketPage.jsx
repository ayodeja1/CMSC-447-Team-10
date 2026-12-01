import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Film, ImagePlus, MapPin } from 'lucide-react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { useCrumbs } from '../layout/AppLayout.jsx'
import TicketDialog from '../TicketDialog.jsx'
import { allowedTicketStatuses, canTicketAction } from '../ticketPermissions.js'
import { readTicket } from '../ticketsClient.js'
import { commentError, fileError, formatBytes, limits, mediaKind, messages, statusLabels, validDate } from '../validation.js'
import { Empty, ErrorState, Field, fieldProps, formatDateTime, Loading, Notice, OverdueBadge, StatusBadge, useResource } from '../ui.jsx'

// S4 Ticket details: lifecycle, assignment, due date, comments, history and media (S8).
export default function TicketPage() {
  const { id: projectId, ticketId } = useParams()
  const { me } = useAuth()
  const state = useResource(async () => api('/tickets/' + ticketId), [ticketId])
  const data = state.data
  const ticket = data ? { ...readTicket(data.ticket, null), overdue: data.ticket.overdue } : null
  useCrumbs([{ label: 'Projects', to: '/projects' }, { label: data?.projectName || 'Project', to: `/projects/${projectId}/sheets` },
    me?.role === 'contractor' ? { label: 'My Tasks', to: '/my-tasks' } : { label: 'Tickets', to: `/projects/${projectId}/tickets` }, { label: ticket?.title || 'Ticket' }])
  const [notice, setNotice] = useState({ kind: 'status', text: '' })
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)

  if (state.loading && !data) return <Loading label="Loading ticket…" />
  if (state.error && !data) return <ErrorState error={state.error} onRetry={state.reload} />
  const role = data.role
  const writable = !data.archived
  const manager = canTicketAction(role, 'edit')
  const statuses = allowedTicketStatuses(role, ticket.status)

  async function patch(body, message) {
    setBusy(true); setNotice({ kind: 'status', text: '' })
    try { await api('/tickets/' + ticket.id, { method: 'PATCH', body }); await state.reload(); setNotice({ kind: 'status', text: message }); return true }
    catch (failure) { setNotice({ kind: 'error', text: failure.status === 403 ? messages.permission : failure.message }); return false }
    finally { setBusy(false) }
  }

  return <article className="ticket-page" aria-labelledby="ticket-title">
    <div className="sheet-heading">
      <div><div className="eyebrow">{ticket.sheetNumber || ticket.sheetTitle} <span>•</span> PAGE {ticket.page}</div>
        <h1 id="ticket-title">{ticket.title}</h1>
        <p className="badge-row"><StatusBadge status={ticket.status} />{ticket.overdue && <OverdueBadge />}
          <span>{ticket.assigneeLabel ? 'Assigned to ' + ticket.assigneeLabel : 'Unassigned'}</span>{ticket.dueDate && <span>· Due {ticket.dueDate} ({data.timezone})</span>}</p></div>
      <div className="heading-actions">
        <Link className="button secondary" to={`/projects/${projectId}/sheets/${ticket.sheetId}?rev=${ticket.revisionId}`}><MapPin size={16} aria-hidden="true" />View on drawing</Link>
        <a className="button secondary" href="#media">Media gallery</a>
        {manager && writable && <button className="button primary" onClick={() => setEditing(true)}>Edit ticket</button>}
      </div>
    </div>
    {data.archived && <p className="readonly-note" role="status">This project is archived; the ticket is read-only.</p>}
    <Notice kind={notice.kind}>{notice.text}</Notice>
    <div className="ticket-layout">
      <div>
        <section className="panel" aria-labelledby="desc-heading"><h2 id="desc-heading">Description</h2><p className="prewrap">{ticket.description || <span className="muted">No description.</span>}</p></section>
        <Comments ticket={ticket} canComment={writable && canTicketAction(role, 'comment')} onPosted={state.reload} />
        <MediaGallery ticketId={ticket.id} canUpload={writable && (manager || ticket.assigneeId === me?.id)} />
      </div>
      <aside className="ticket-side">
        <section className="panel" aria-labelledby="status-heading"><h2 id="status-heading">Status</h2>
          {statuses.length > 0 && writable ? <Field id="ticket-status" label="Update ticket status">
            <select id="ticket-status" value={ticket.status} disabled={busy} onChange={event => patch({ status: event.target.value }, `Status changed to ${statusLabels[event.target.value]}.`)}>
              {statuses.map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}</select></Field>
            : <p><StatusBadge status={ticket.status} /></p>}
          <p className="form-hint">{manager ? 'Project Managers and Admins can complete and reopen tickets.' : 'Contractors move assigned tickets through In Progress and Review; a Project Manager marks them Complete.'}</p>
        </section>
        {manager && <Assignment ticket={ticket} projectId={projectId} disabled={busy || !writable} onSave={patch} />}
        <section className="panel" aria-labelledby="history-heading"><h2 id="history-heading">Status history</h2>
          {data.activity.length ? <ol className="timeline">{data.activity.map(entry => <li key={entry.id}>
            <strong>{entry.old_status ? `${statusLabels[entry.old_status]} → ${statusLabels[entry.new_status]}` : `Created as ${statusLabels[entry.new_status]}`}</strong>
            <span>{entry.actor_label} · {formatDateTime(entry.occurred_at)}</span></li>)}</ol> : <p className="muted">No status changes yet.</p>}
        </section>
      </aside>
    </div>
    {editing && <TicketDialog ticket={ticket} page={ticket.page} onCancel={() => setEditing(false)}
      onCreate={async details => { const saved = await patch({ title: details.title, description: details.description }, 'Ticket details saved.'); if (saved) setEditing(false); return saved }} />}
  </article>
}

function Assignment({ ticket, projectId, disabled, onSave }) {
  const contractors = useResource(async () => (await api(`/projects/${projectId}/contractors`)).contractors, [projectId])
  const [assignee, setAssignee] = useState(ticket.assigneeId || '')
  const [due, setDue] = useState(ticket.dueDate || '')
  const [dueError, setDueError] = useState(null)
  useEffect(() => { setAssignee(ticket.assigneeId || ''); setDue(ticket.dueDate || '') }, [ticket.assigneeId, ticket.dueDate])
  const changed = assignee !== (ticket.assigneeId || '') || due !== (ticket.dueDate || '')
  return <section className="panel" aria-labelledby="assign-heading"><h2 id="assign-heading">Assignment</h2>
    <form className="stack-form" noValidate onSubmit={async event => {
      event.preventDefault()
      if (due && !validDate(due)) { setDueError(messages.dueDate); return }
      await onSave({ assignee_id: assignee || null, due_date: due || null }, 'Assignment saved.')
    }}>
      <Field id="assign-contractor" label="Assignee">
        <select id="assign-contractor" value={assignee} disabled={disabled || !contractors.data} onChange={event => setAssignee(event.target.value)}>
          <option value="">Unassigned</option>{(contractors.data || []).map(person => <option key={person.id} value={person.id}>{person.displayName}</option>)}
          {ticket.assigneeId && contractors.data && !contractors.data.some(person => person.id === ticket.assigneeId) && <option value={ticket.assigneeId}>{ticket.assigneeLabel || 'Former member'}</option>}
        </select>
      </Field>
      <Field id="assign-due" label="Due date" error={dueError}>
        <input {...fieldProps('assign-due', dueError)} type="date" value={due} disabled={disabled} onChange={event => { setDue(event.target.value); setDueError(null) }} />
      </Field>
      {contractors.error && <p className="field-error">{contractors.error.message}</p>}
      <button className="button primary inline-button" disabled={disabled || !changed}>Save assignment</button>
    </form>
  </section>
}

function Comments({ ticket, canComment, onPosted }) {
  const [text, setText] = useState('')
  const [error, setError] = useState(null)
  const [posting, setPosting] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const problem = commentError(text)
    setError(problem)
    if (problem) return
    setPosting(true)
    try { await api('/tickets/' + ticket.id + '/comments', { method: 'POST', body: { text: text.trim() } }); setText(''); await onPosted() }
    catch (failure) { setError(failure.message) }
    finally { setPosting(false) }
  }
  return <section className="panel" aria-labelledby="comments-heading"><h2 id="comments-heading">Comments</h2>
    {ticket.comments.length ? <ol className="ticket-comments">{ticket.comments.map(comment => <li key={comment.id}>
      <strong>{comment.author_label || 'Project participant'}</strong> <span className="muted">{formatDateTime(comment.created_at)}</span><p className="prewrap">{comment.text}</p></li>)}</ol>
      : <p className="muted">No comments yet.</p>}
    {canComment && <form className="stack-form" onSubmit={submit} noValidate>
      <Field id="comment-text" label="Add a comment" error={error}>
        <textarea {...fieldProps('comment-text', error)} rows={3} maxLength={limits.comment} value={text} disabled={posting} onChange={event => { setText(event.target.value); setError(null) }} />
      </Field>
      <button className="button secondary inline-button" disabled={posting}>{posting ? 'Posting…' : 'Post comment'}</button>
    </form>}
  </section>
}

function MediaGallery({ ticketId, canUpload }) {
  const media = useResource(async () => (await api('/tickets/' + ticketId + '/media')).media, [ticketId])
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [viewing, setViewing] = useState(null)
  const input = useRef(null)
  const dialog = useRef(null)
  useEffect(() => { if (viewing) dialog.current?.showModal() }, [viewing])

  async function upload(file) {
    const kind = mediaKind(file)
    const problem = kind ? fileError(file, kind) : 'Upload a JPEG, PNG or HEIC photo up to 10 MB, or an MP4 or MOV video up to 100 MB.'
    setError(problem)
    if (problem) return
    setUploading(true)
    try { const { media: item } = await api('/tickets/' + ticketId + '/media', { method: 'POST', file }); media.setData(list => [...(list || []), item]) }
    catch (failure) { setError(failure.message) }
    finally { setUploading(false) }
  }
  async function open(item) {
    try { setViewing({ ...item, ...(await api('/media/' + item.id + '/url')) }) } catch (failure) { setError(failure.message) }
  }
  const shown = (media.data || []).filter(item => filter === 'all' || item.mediaType === filter)

  return <section className="panel" id="media" aria-labelledby="media-heading" tabIndex={-1}>
    <div className="row-head"><h2 id="media-heading">Media gallery</h2>
      <div className="row-actions">
        <label className="sr-only" htmlFor="media-filter">Show</label>
        <select id="media-filter" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All media</option><option value="photo">Photos</option><option value="video">Videos</option></select>
        {canUpload && <><input ref={input} type="file" hidden accept="image/jpeg,image/png,image/heic,image/heif,video/mp4,video/quicktime,.heic,.heif,.mov"
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file) }} />
          <button className="button primary" disabled={uploading} onClick={() => input.current?.click()}><ImagePlus size={16} aria-hidden="true" />{uploading ? 'Uploading…' : 'Add media'}</button></>}
      </div></div>
    <p className="form-hint">Photos up to 10 MB (JPEG, PNG, HEIC) · videos up to 100 MB (MP4, MOV). Select a thumbnail to view it at full size.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    {media.loading && !media.data ? <Loading label="Loading media…" /> : media.error ? <ErrorState error={media.error} onRetry={media.reload} /> :
      !shown.length ? <Empty title="No media yet">{canUpload ? 'Add photos or videos as evidence for this ticket.' : 'Photos and videos added to this ticket appear here.'}</Empty> :
      <ul className="media-grid" aria-label="Ticket media">{shown.map(item => <li key={item.id}>
        <button className="media-thumb" onClick={() => open(item)} aria-label={`View ${item.mediaType} ${item.fileName}`}>
          {item.thumbnailUrl ? <img src={item.thumbnailUrl} alt="" loading="lazy" /> : <span className="media-placeholder">{item.mediaType === 'video' ? <Film size={26} aria-hidden="true" /> : 'Photo'}</span>}
        </button>
        <span className="media-caption">{item.fileName}<br />{item.uploaderLabel} · {formatDateTime(item.createdAt)} · {formatBytes(item.sizeBytes)}</span>
      </li>)}</ul>}
    {viewing && <dialog ref={dialog} className="media-dialog" aria-label={viewing.fileName} onClose={() => setViewing(null)}>
      {viewing.mediaType === 'video' ? <video src={viewing.url} controls autoPlay /> : viewing.mimeType === 'image/heic' || viewing.mimeType === 'image/heif'
        ? <p>This HEIC photo cannot be displayed by every browser. <a href={viewing.url} download={viewing.fileName}>Download it</a> to view.</p>
        : <img src={viewing.url} alt={viewing.fileName} />}
      <div className="ticket-dialog-actions"><a className="button secondary" href={viewing.url} download={viewing.fileName}>Download</a>
        <button className="button primary" onClick={() => dialog.current?.close()} autoFocus>Back to ticket</button></div>
    </dialog>}
  </section>
}
