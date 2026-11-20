import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { FileText, Upload } from 'lucide-react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { useCrumbs } from '../layout/AppLayout.jsx'
import { managerRoles } from '../routing.js'
import { groupSheets, latestRevision } from '../sheets.js'
import { disciplines, fileError, formatBytes, messages } from '../validation.js'
import { Empty, Field, fieldProps, formatDateTime, Notice, PageHeader, Resource, useResource } from '../ui.jsx'

export function useProject(projectId) {
  return useResource(async () => (await api('/projects/' + projectId)).project, [projectId])
}

export default function SheetsPage() {
  const { id } = useParams()
  const { me } = useAuth()
  const project = useProject(id)
  const sheets = useResource(async () => (await api('/projects/' + id + '/sheets')).sheets, [id])
  useCrumbs([{ label: 'Projects', to: '/projects' }, { label: project.data?.name || 'Project', to: '/projects/' + id + '/sheets' }, { label: 'Sheets' }])
  const canManage = managerRoles.includes(me?.role) && project.data && !project.data.archived
  const [notice, setNotice] = useState({ kind: 'status', text: '' })
  const [uploading, setUploading] = useState('')
  const picker = useRef(null)
  const [target, setTarget] = useState(null)

  async function uploadRevision(sheet, file) {
    const problem = fileError(file, 'drawing')
    if (problem) { setNotice({ kind: 'error', text: problem }); return false }
    setUploading(sheet.id); setNotice({ kind: 'status', text: '' })
    try {
      const { revision } = await api('/drawings?sheetId=' + sheet.id, { method: 'POST', file })
      setNotice({ kind: 'status', text: `Revision ${revision.revisionNo} of ${sheet.sheetNumber || sheet.title} uploaded (${revision.pageCount} ${revision.pageCount === 1 ? 'page' : 'pages'}).` })
      await sheets.reload(); return true
    } catch (failure) { setNotice({ kind: 'error', text: failure.message }); return false }
    finally { setUploading('') }
  }

  return <>
    <PageHeader eyebrow={project.data?.archived ? 'ARCHIVED PROJECT · READ-ONLY' : 'PROJECT'} title={project.data ? project.data.name + ' sheets' : 'Sheets'}
      description="Drawings grouped by discipline. Open a sheet to view its latest revision, tickets and markups." />
    <Notice kind={notice.kind}>{notice.text}</Notice>
    {canManage && <AddSheet projectId={id} onCreated={async (sheet, file) => {
      await sheets.reload()
      return file ? uploadRevision(sheet, file) : true
    }} busy={Boolean(uploading)} />}
    <input ref={picker} type="file" hidden accept="application/pdf,image/png,image/jpeg" aria-hidden="true" tabIndex={-1}
      onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file && target) void uploadRevision(target, file) }} />
    <Resource state={sheets} empty={<Empty title="No sheets yet">{canManage ? 'Add the first sheet above and upload its drawing.' : 'A Project Manager or Admin adds sheets and uploads drawings.'}</Empty>}>
      {list => groupSheets(list).map(group => <section key={group.discipline} className="panel" aria-labelledby={'group-' + group.discipline}>
        <h2 id={'group-' + group.discipline} className="group-title">{group.discipline}<span className="muted"> · {group.sheets.length}</span></h2>
        <ul className="row-list">{group.sheets.map(sheet => {
          const latest = latestRevision(sheet)
          return <li key={sheet.id} className="row-item">
            <div className="sheet-row"><FileText size={18} aria-hidden="true" />
              <div><strong>{sheet.sheetNumber && <span className="sheet-code">{sheet.sheetNumber}</span>} {sheet.title}</strong>
                <span>{latest ? `Revision ${latest.revisionNo} · ${latest.pageCount} ${latest.pageCount === 1 ? 'page' : 'pages'} · ${formatBytes(latest.sizeBytes)} · ${formatDateTime(latest.createdAt)}` : 'No drawing uploaded yet'}</span></div>
            </div>
            <div className="row-actions">
              {canManage && <button className="button secondary" disabled={Boolean(uploading)} onClick={() => { setTarget(sheet); picker.current?.click() }}>
                <Upload size={15} aria-hidden="true" />{uploading === sheet.id ? 'Uploading…' : latest ? 'Upload new revision' : 'Upload drawing'}</button>}
              {latest ? <Link className="button primary" to={'/projects/' + id + '/sheets/' + sheet.id}>Open sheet</Link> : <span className="muted">Not viewable yet</span>}
            </div>
          </li>
        })}</ul>
      </section>)}
    </Resource>
  </>
}

function AddSheet({ projectId, onCreated, busy }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ title: '', sheetNumber: '', discipline: 'Architectural', file: null })
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState('')
  const [saving, setSaving] = useState(false)
  const fileInput = useRef(null)

  async function submit(event) {
    event.preventDefault()
    const found = {}
    if (!form.title.trim() || form.title.trim().length > 120) found.title = messages.sheetTitle
    if (form.sheetNumber.trim().length > 20) found.sheetNumber = messages.sheetNumber
    const fileProblem = fileError(form.file, 'drawing')
    if (fileProblem) found.file = form.file ? fileProblem : 'Choose a PDF, PNG or JPEG drawing up to 50 MB.'
    setErrors(found); setFailure('')
    if (Object.keys(found).length) return
    setSaving(true)
    try {
      const { sheet } = await api('/projects/' + projectId + '/sheets', { method: 'POST', body: { title: form.title.trim(), sheetNumber: form.sheetNumber.trim(), discipline: form.discipline } })
      if (await onCreated(sheet, form.file)) { setForm({ title: '', sheetNumber: '', discipline: form.discipline, file: null }); if (fileInput.current) fileInput.current.value = ''; setOpen(false) }
    } catch (caught) { setFailure(caught.message) }
    finally { setSaving(false) }
  }

  if (!open) return <div className="heading-actions page-actions"><button className="button primary" onClick={() => setOpen(true)}>Add sheet</button></div>
  return <section className="panel" aria-labelledby="add-sheet-heading">
    <h2 id="add-sheet-heading">Add sheet</h2>
    <form className="inline-form" onSubmit={submit} noValidate>
      <Field id="sheet-number" label="Sheet number" error={errors.sheetNumber} hint="For example A-101">
        <input {...fieldProps('sheet-number', errors.sheetNumber)} maxLength={20} value={form.sheetNumber} onChange={event => setForm({ ...form, sheetNumber: event.target.value })} />
      </Field>
      <Field id="sheet-title" label="Sheet title" error={errors.title}>
        <input {...fieldProps('sheet-title', errors.title)} maxLength={120} value={form.title} onChange={event => { setForm({ ...form, title: event.target.value }); setErrors({ ...errors, title: null }) }} />
      </Field>
      <Field id="sheet-discipline" label="Discipline">
        <select id="sheet-discipline" value={form.discipline} onChange={event => setForm({ ...form, discipline: event.target.value })}>{disciplines.map(name => <option key={name}>{name}</option>)}</select>
      </Field>
      <Field id="sheet-file" label="Drawing (PDF or image, up to 50 MB)" error={errors.file}>
        <input ref={fileInput} {...fieldProps('sheet-file', errors.file)} type="file" accept="application/pdf,image/png,image/jpeg"
          onChange={event => { const file = event.target.files?.[0] || null; setForm({ ...form, file }); setErrors({ ...errors, file: file ? fileError(file, 'drawing') : null }) }} />
      </Field>
      <div className="row-actions"><button type="button" className="button secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</button>
        <button className="button primary" disabled={saving || busy}>{saving || busy ? 'Saving…' : 'Add sheet'}</button></div>
    </form>
    <Notice kind="error">{failure}</Notice>
  </section>
}
