import { useMemo, useState } from 'react'
import { FileDown } from 'lucide-react'
import { api, saveBlob } from '../api.js'
import { readTicket } from '../ticketsClient.js'
import { statusLabels, statusOrder } from '../validation.js'
import { Empty, Notice, Resource, StatusBadge, useResource } from '../ui.jsx'

// S10 Export Report: choose filters, preview the matching tickets, export a PDF.
export default function ExportReport({ projectId, projectName, contractors, sheets, onClose }) {
  const all = useResource(async () => (await api(`/projects/${projectId}/tickets`)).tickets.map((row, index) => readTicket(row, index + 1)), [projectId])
  const [chosen, setChosen] = useState(() => new Set(['open', 'in_progress', 'ready_for_review']))
  const [contractor, setContractor] = useState('')
  const [sheet, setSheet] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState({ kind: 'status', text: '' })
  const preview = useMemo(() => (all.data || []).filter(ticket => chosen.has(ticket.status)
    && (!contractor || (contractor === 'unassigned' ? !ticket.assigneeId : ticket.assigneeId === contractor)) && (!sheet || ticket.sheetId === sheet)), [all.data, chosen, contractor, sheet])
  const toggle = status => setChosen(current => { const next = new Set(current); if (next.has(status)) next.delete(status); else next.add(status); return next })

  async function exportPdf() {
    setBusy(true); setNotice({ kind: 'status', text: '' })
    try {
      const blob = await api(`/projects/${projectId}/reports`, { method: 'POST', body: { statuses: [...chosen], contractorId: contractor || null, sheetId: sheet || null } })
      saveBlob(blob, `${projectName.replace(/[^\w .-]/g, '_')} punch list.pdf`)
      setNotice({ kind: 'status', text: preview.length ? `Exported ${preview.length} ${preview.length === 1 ? 'ticket' : 'tickets'}.` : 'Exported a report stating that no tickets match the selected filters.' })
    } catch (failure) { setNotice({ kind: 'error', text: 'The report could not be exported: ' + failure.message }) }
    finally { setBusy(false) }
  }

  return <section className="panel report-panel" aria-labelledby="report-heading">
    <div className="row-head"><h2 id="report-heading">Export punch list report</h2><button className="button secondary" onClick={onClose}>Close</button></div>
    <p>Create a PDF of tickets for project handoff. Exporting never changes any ticket.</p>
    <div className="report-grid">
      <div className="stack-form">
        <fieldset><legend>Status</legend>
          {statusOrder.map(status => <label key={status} className="checkbox"><input type="checkbox" checked={chosen.has(status)} onChange={() => toggle(status)} />{statusLabels[status]}</label>)}
        </fieldset>
        <div className="field"><label htmlFor="report-contractor">Contractor</label>
          <select id="report-contractor" value={contractor} onChange={event => setContractor(event.target.value)}>
            <option value="">All contractors</option><option value="unassigned">Unassigned</option>
            {(contractors || []).map(person => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select></div>
        <div className="field"><label htmlFor="report-sheet">Sheets</label>
          <select id="report-sheet" value={sheet} onChange={event => setSheet(event.target.value)}>
            <option value="">All sheets</option>{(sheets || []).map(item => <option key={item.id} value={item.id}>{[item.sheetNumber, item.title].filter(Boolean).join(' · ')}</option>)}</select></div>
        <button className="button primary inline-button" disabled={busy || !chosen.size} onClick={exportPdf}><FileDown size={16} aria-hidden="true" />{busy ? 'Generating…' : 'Export PDF'}</button>
        {!chosen.size && <p className="field-error">Choose at least one status.</p>}
        <Notice kind={notice.kind}>{notice.text}</Notice>
      </div>
      <div><h3 className="group-title">Preview · {preview.length} {preview.length === 1 ? 'ticket matches' : 'tickets match'}</h3>
        <Resource state={all} isEmpty={() => !preview.length} empty={<Empty title="No tickets match the selected filters">The PDF will say so.</Empty>}>
          {() => <ol className="report-preview">{preview.slice(0, 50).map(ticket => <li key={ticket.id}><strong>{ticket.title}</strong>
            <span>{ticket.sheetNumber || ticket.sheetTitle}, page {ticket.page} · <StatusBadge status={ticket.status} /> · {ticket.assigneeLabel || 'Unassigned'}{ticket.dueDate ? ' · due ' + ticket.dueDate : ''}</span></li>)}
            {preview.length > 50 && <li className="muted">…and {preview.length - 50} more</li>}</ol>}
        </Resource>
      </div>
    </div>
  </section>
}
