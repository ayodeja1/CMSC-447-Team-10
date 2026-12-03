import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import { useCrumbs } from '../layout/AppLayout.jsx'
import { byDueDate, readTicket } from '../ticketsClient.js'
import { statusLabels, statusOrder } from '../validation.js'
import { Empty, OverdueBadge, PageHeader, Resource, StatusBadge, useResource } from '../ui.jsx'

// S6 Tasks: tickets assigned to the signed-in Contractor, sorted by due date.
export default function MyTasksPage() {
  useCrumbs([{ label: 'My Tasks' }])
  const tasks = useResource(async () => (await api('/my-tasks')).tickets.map((row, index) => ({ ...readTicket(row, index + 1), overdue: row.overdue, projectName: row.project_name })), [])
  const [status, setStatus] = useState('active')
  const [sort, setSort] = useState('due')
  const shown = (tasks.data || []).filter(task => status === 'all' || (status === 'active' ? task.status !== 'closed' : task.status === status))
    .sort(sort === 'due' ? byDueDate : (a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status) || byDueDate(a, b))
  const overdue = (tasks.data || []).filter(task => task.overdue).length
  const open = (tasks.data || []).filter(task => task.status !== 'closed').length
  return <>
    <PageHeader eyebrow="MY ASSIGNED TICKETS" title="Tasks" description={tasks.data ? `${open} open · ${overdue} overdue · sorted by due date. Selecting a ticket opens its details.` : 'Tickets assigned to you across your projects.'} />
    <form className="filters" aria-label="Filter tasks" onSubmit={event => event.preventDefault()}>
      <label>Status<select value={status} onChange={event => setStatus(event.target.value)}>
        <option value="active">Not complete</option><option value="all">All statuses</option>{statusOrder.map(value => <option key={value} value={value}>{statusLabels[value]}</option>)}</select></label>
      <label>Sort<select value={sort} onChange={event => setSort(event.target.value)}><option value="due">Due date</option><option value="status">Status</option></select></label>
    </form>
    <Resource state={tasks} isEmpty={() => !shown.length} empty={<Empty title={tasks.data?.length ? 'No tasks match this filter' : 'No tickets are assigned to you'}>{tasks.data?.length ? 'Choose another status.' : 'When a Project Manager assigns you a ticket it appears here.'}</Empty>}>
      {() => <div className="table-wrap"><table className="data-table">
        <caption className="sr-only">Your assigned tickets</caption>
        <thead><tr><th scope="col">Ticket</th><th scope="col">Project</th><th scope="col">Sheet</th><th scope="col">Status</th><th scope="col">Due date</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{shown.map(task => <tr key={task.id} className={task.overdue ? 'overdue-row' : undefined}>
          <td><strong>{task.title}</strong> {task.overdue && <OverdueBadge />}</td><td>{task.projectName}</td>
          <td>{task.sheetNumber || task.sheetTitle} · Page {task.page}</td><td><StatusBadge status={task.status} /></td><td>{task.dueDate || '—'}</td>
          <td><Link className="button secondary" to={`/projects/${task.projectId}/tickets/${task.id}`}>Open ticket</Link></td>
        </tr>)}</tbody>
      </table></div>}
    </Resource>
  </>
}
