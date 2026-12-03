import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api.js'
import { useCrumbs } from '../layout/AppLayout.jsx'
import { allowedTicketStatuses } from '../ticketPermissions.js'
import { readTicket, statusCounts } from '../ticketsClient.js'
import { statusLabels, statusOrder } from '../validation.js'
import { Empty, Notice, OverdueBadge, PageHeader, Resource, StatusBadge, useResource } from '../ui.jsx'
import { useAuth } from '../auth.jsx'
import { useProject } from './SheetsPage.jsx'
import ExportReport from './ExportReport.jsx'

// All tickets in a project (Project Managers and Admins): filters plus quick assign/status.
export default function TicketsPage() {
  const { id } = useParams()
  const { me } = useAuth()
  const [params, setParams] = useSearchParams()
  const project = useProject(id)
  const filters = { status: params.get('status') || '', contractor: params.get('contractor') || '', sheet: params.get('sheet') || '', overdue: params.get('overdue') === 'true' }
  const query = new URLSearchParams(Object.entries({ ...filters, overdue: filters.overdue ? 'true' : '' }).filter(([, value]) => value)).toString()
  const tickets = useResource(async () => (await api(`/projects/${id}/tickets${query ? '?' + query : ''}`)).tickets.map((row, index) => ({ ...readTicket(row, index + 1), overdue: row.overdue })), [id, query])
  const contractors = useResource(async () => (await api(`/projects/${id}/contractors`)).contractors, [id])
  const sheets = useResource(async () => (await api(`/projects/${id}/sheets`)).sheets, [id])
  const [notice, setNotice] = useState({ kind: 'status', text: '' })
  const [busy, setBusy] = useState('')
  const [reporting, setReporting] = useState(false)
  useCrumbs([{ label: 'Projects', to: '/projects' }, { label: project.data?.name || 'Project', to: `/projects/${id}/sheets` }, { label: 'Tickets' }])
  const readOnly = Boolean(project.data?.archived)
  const setFilter = (key, value) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next, { replace: true }) }

  async function change(ticket, patch, message) {
    setBusy(ticket.id); setNotice({ kind: 'status', text: '' })
    try {
      const { ticket: saved } = await api('/tickets/' + ticket.id, { method: 'PATCH', body: patch })
      tickets.setData(list => list.map(item => item.id === ticket.id ? { ...readTicket(saved, item.number), overdue: saved.overdue } : item))
      setNotice({ kind: 'status', text: message })
    } catch (failure) { setNotice({ kind: 'error', text: failure.message }) }
    finally { setBusy('') }
  }

  const counts = statusCounts(tickets.data || [])
  return <>
    <PageHeader eyebrow={readOnly ? 'ARCHIVED PROJECT · READ-ONLY' : 'PUNCH LIST'} title="All tickets"
      actions={<button className="button primary" aria-expanded={reporting} onClick={() => setReporting(value => !value)}>Export report</button>}
      description={tickets.data ? `${tickets.data.length} shown · ${statusOrder.map(status => `${counts[status]} ${statusLabels[status]}`).join(' · ')}` : 'Every ticket in this project.'} />
    {reporting && <ExportReport projectId={id} projectName={project.data?.name || 'Project'} contractors={contractors.data} sheets={sheets.data} onClose={() => setReporting(false)} />}
    <form className="filters" role="search" aria-label="Filter tickets" onSubmit={event => event.preventDefault()}>
      <label>Status<select value={filters.status} onChange={event => setFilter('status', event.target.value)}>
        <option value="">All statuses</option>{statusOrder.map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}</select></label>
      <label>Contractor<select value={filters.contractor} onChange={event => setFilter('contractor', event.target.value)}>
        <option value="">All contractors</option><option value="unassigned">Unassigned</option>
        {(contractors.data || []).map(person => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select></label>
      <label>Sheet<select value={filters.sheet} onChange={event => setFilter('sheet', event.target.value)}>
        <option value="">All sheets</option>{(sheets.data || []).map(sheet => <option key={sheet.id} value={sheet.id}>{[sheet.sheetNumber, sheet.title].filter(Boolean).join(' · ')}</option>)}</select></label>
      <label className="checkbox"><input type="checkbox" checked={filters.overdue} onChange={event => setFilter('overdue', event.target.checked ? 'true' : '')} />Overdue only</label>
      {query && <button type="button" className="button secondary" onClick={() => setParams({}, { replace: true })}>Clear filters</button>}
    </form>
    <Notice kind={notice.kind}>{notice.text}</Notice>
    <Resource state={tickets} empty={<Empty title={query ? 'No tickets match these filters' : 'No tickets yet'}>{query ? 'Change or clear the filters.' : 'Open a sheet and use Place ticket to add the first one.'}</Empty>}>
      {list => <div className="table-wrap"><table className="data-table">
        <caption className="sr-only">Tickets in {project.data?.name}</caption>
        <thead><tr><th scope="col">Ticket</th><th scope="col">Sheet</th><th scope="col">Status</th><th scope="col">Assignee</th><th scope="col">Due</th></tr></thead>
        <tbody>{list.map(ticket => <tr key={ticket.id}>
          <td><Link to={`/projects/${id}/tickets/${ticket.id}`}>{ticket.title}</Link></td>
          <td>{ticket.sheetNumber || ticket.sheetTitle} · p.{ticket.page}</td>
          <td><div className="cell-stack">
            <label className="sr-only" htmlFor={'status-' + ticket.id}>Status of {ticket.title}</label>
            <select id={'status-' + ticket.id} value={ticket.status} disabled={readOnly || busy === ticket.id} onChange={event => change(ticket, { status: event.target.value }, `“${ticket.title}” is now ${statusLabels[event.target.value]}.`)}>
              {allowedTicketStatuses(me?.role, ticket.status).map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}
            </select>{ticket.overdue && <OverdueBadge />}</div></td>
          <td><label className="sr-only" htmlFor={'assignee-' + ticket.id}>Assignee of {ticket.title}</label>
            <select id={'assignee-' + ticket.id} value={ticket.assigneeId || ''} disabled={readOnly || busy === ticket.id || !contractors.data}
              onChange={event => change(ticket, { assignee_id: event.target.value || null }, event.target.value ? `“${ticket.title}” assigned.` : `“${ticket.title}” unassigned.`)}>
              <option value="">Unassigned</option>
              {(contractors.data || []).map(person => <option key={person.id} value={person.id}>{person.displayName}</option>)}
              {ticket.assigneeId && !(contractors.data || []).some(person => person.id === ticket.assigneeId) && <option value={ticket.assigneeId}>{ticket.assigneeLabel || 'Former member'}</option>}
            </select></td>
          <td>{ticket.dueDate || '—'}</td>
        </tr>)}</tbody>
      </table></div>}
    </Resource>
    <p className="form-hint">Statuses: {statusOrder.map(status => <StatusBadge key={status} status={status} />)} · Overdue uses the project time zone ({project.data?.timezone || '…'}).</p>
  </>
}
