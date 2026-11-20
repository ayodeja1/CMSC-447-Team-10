import { useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Download, FileUp, Trash2 } from 'lucide-react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { useCrumbs } from '../layout/AppLayout.jsx'
import { managerRoles } from '../routing.js'
import { fileError, formatBytes } from '../validation.js'
import { Empty, formatDateTime, Notice, PageHeader, Resource, useConfirm, useResource } from '../ui.jsx'
import { useProject } from './SheetsPage.jsx'

// Per-project documents: members download; Project Managers and Admins upload and delete.
export default function DocumentsPage() {
  const { id } = useParams()
  const { me } = useAuth()
  const project = useProject(id)
  const documents = useResource(async () => (await api(`/projects/${id}/documents`)).documents, [id])
  useCrumbs([{ label: 'Projects', to: '/projects' }, { label: project.data?.name || 'Project', to: `/projects/${id}/sheets` }, { label: 'Documents' }])
  const canManage = managerRoles.includes(me?.role) && project.data && !project.data.archived
  const [notice, setNotice] = useState({ kind: 'status', text: '' })
  const [busy, setBusy] = useState('')
  const [dialog, confirm] = useConfirm()
  const input = useRef(null)

  async function upload(file) {
    const problem = fileError(file, 'document')
    if (problem) { setNotice({ kind: 'error', text: problem }); return }
    setBusy('upload'); setNotice({ kind: 'status', text: '' })
    try {
      const { document } = await api(`/projects/${id}/documents`, { method: 'POST', file })
      documents.setData(list => [document, ...(list || [])]); setNotice({ kind: 'status', text: `Uploaded ${document.fileName}.` })
    } catch (failure) { setNotice({ kind: 'error', text: failure.message }) }
    finally { setBusy('') }
  }
  async function download(document) {
    try { window.location.assign((await api(`/documents/${document.id}/url`)).url) } catch (failure) { setNotice({ kind: 'error', text: failure.message }) }
  }
  async function remove(document) {
    if (!await confirm({ title: 'Delete document?', message: `${document.fileName} will be removed for everyone on this project.`, action: 'Delete', danger: true })) return
    setBusy(document.id)
    try { await api(`/documents/${document.id}`, { method: 'DELETE' }); documents.setData(list => list.filter(item => item.id !== document.id)); setNotice({ kind: 'status', text: `Deleted ${document.fileName}.` }) }
    catch (failure) { setNotice({ kind: 'error', text: failure.message }) }
    finally { setBusy('') }
  }

  return <>
    {dialog}
    <PageHeader eyebrow={project.data?.archived ? 'ARCHIVED PROJECT · READ-ONLY' : 'PROJECT FILES'} title="Documents" description="Specifications, submittals and other project files. Everyone on the project can download them."
      actions={canManage && <><input ref={input} type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.docx,.xlsx" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file) }} />
        <button className="button primary" disabled={busy === 'upload'} onClick={() => input.current?.click()}><FileUp size={16} aria-hidden="true" />{busy === 'upload' ? 'Uploading…' : 'Upload document'}</button></>} />
    {canManage && <p className="form-hint">PDF, images, Word, Excel, CSV or text files up to 50 MB.</p>}
    <Notice kind={notice.kind}>{notice.text}</Notice>
    <Resource state={documents} empty={<Empty title="No documents yet">{canManage ? 'Upload the first project file.' : 'Project Managers and Admins add documents here.'}</Empty>}>
      {list => <div className="table-wrap"><table className="data-table">
        <caption className="sr-only">Project documents</caption>
        <thead><tr><th scope="col">Name</th><th scope="col">Size</th><th scope="col">Uploaded</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{list.map(document => <tr key={document.id}>
          <td>{document.fileName}</td><td>{formatBytes(document.sizeBytes)}</td><td>{document.uploaderLabel} · {formatDateTime(document.createdAt)}</td>
          <td><div className="row-actions">
            <button className="button secondary" onClick={() => download(document)} aria-label={'Download ' + document.fileName}><Download size={15} aria-hidden="true" />Download</button>
            {canManage && <button className="button secondary" disabled={busy === document.id} onClick={() => remove(document)} aria-label={'Delete ' + document.fileName}><Trash2 size={15} aria-hidden="true" />Delete</button>}
          </div></td>
        </tr>)}</tbody>
      </table></div>}
    </Resource>
  </>
}
