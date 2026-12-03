import { useMemo, useState } from 'react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { useCrumbs, useShell } from '../layout/AppLayout.jsx'
import { roleLabels } from '../routing.js'
import { limits, projectNameError } from '../validation.js'
import { Empty, Field, fieldProps, formatDateTime, Notice, PageHeader, Resource, Tabs, useConfirm, useResource } from '../ui.jsx'

const allRoleLabels = { ...roleLabels, pending: 'Pending', denied: 'Denied' }
const actionLabels = {
  ROLE_ASSIGNED: 'Role changed', USER_DEACTIVATED: 'User deactivated', USER_REACTIVATED: 'User reactivated', PROJECT_CREATED: 'Project created',
  PROJECT_ARCHIVED: 'Project archived', PROJECT_RESTORED: 'Project restored', MEMBER_ADDED: 'Member added', MEMBER_REMOVED: 'Member removed',
}
const timezones = (() => { try { return Intl.supportedValuesOf('timeZone') } catch { return ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'UTC'] } })()

// S9 Admin and Plan Members.
export default function AdminPage() {
  useCrumbs([{ label: 'Settings', to: '/settings' }, { label: 'Admin' }])
  const { me } = useAuth()
  const { reloadProjects } = useShell()
  const users = useResource(async () => (await api('/admin/users')).users, [])
  const projects = useResource(async () => (await api('/admin/projects')).projects, [])
  const audit = useResource(async () => (await api('/admin/audit?limit=200')).entries, [])
  const [tab, setTab] = useState('pending')
  const [notice, setNotice] = useState({ kind: 'status', text: '' })
  const [busy, setBusy] = useState('')
  const [dialog, confirm] = useConfirm()
  const pending = (users.data || []).filter(user => user.role === 'pending')

  // Runs an admin change, then refreshes everything it can affect.
  async function run(key, work, success) {
    setBusy(key); setNotice({ kind: 'status', text: '' })
    try {
      await work()
      setNotice({ kind: 'status', text: success })
      await Promise.all([users.reload(), projects.reload(), audit.reload(), reloadProjects()])
    } catch (failure) { setNotice({ kind: 'error', text: failure.message }) }
    finally { setBusy('') }
  }
  const setRole = (user, role) => run('role-' + user.id, () => api('/admin/users/' + user.id + '/role', { method: 'PATCH', body: { role } }),
    `${user.displayName || user.email} is now ${allRoleLabels[role]}.`)

  const tabs = [
    { key: 'pending', label: 'Pending approvals', count: pending.length },
    { key: 'users', label: 'Users' }, { key: 'projects', label: 'Projects and members' }, { key: 'audit', label: 'Audit log' },
  ]
  return <>
    <PageHeader eyebrow="ADMIN" title="Users and plan members" description="Assign roles and manage who can access each project. Every change is recorded in the audit log." />
    <Tabs tabs={tabs} active={tab} onChange={setTab} label="Admin sections" />
    <Notice kind={notice.kind}>{notice.text}</Notice>
    {dialog}
    <section role="tabpanel" id={'panel-' + tab} aria-labelledby={'tab-' + tab} className="panel">
      {tab === 'pending' && <Resource state={users} isEmpty={() => !pending.length} empty={<Empty title="No pending sign-ups">New accounts appear here until you approve or deny them.</Empty>}>
        {() => <PendingList users={pending} busy={busy} onApprove={setRole}
          onDeny={async user => { if (await confirm({ title: 'Deny access?', message: `${user.displayName || user.email} will see “access denied” and cannot use SiteSync. You can change this later.`, action: 'Deny access', danger: true })) await setRole(user, 'denied') }} />}
      </Resource>}
      {tab === 'users' && <Resource state={users} empty={<Empty title="No users yet" />}>
        {list => <UsersTable users={list} me={me} busy={busy} onRole={setRole}
          onActive={async (user, active) => {
            if (!active && !await confirm({ title: 'Deactivate user?', message: `${user.displayName || user.email} will be signed out of all project access until reactivated.`, action: 'Deactivate', danger: true })) return
            await run('active-' + user.id, () => api('/admin/users/' + user.id, { method: 'PATCH', body: { isActive: active } }), active ? 'User reactivated.' : 'User deactivated.')
          }} />}
      </Resource>}
      {tab === 'projects' && <ProjectsAdmin projects={projects} users={users.data || []} me={me} busy={busy} run={run} confirm={confirm} />}
      {tab === 'audit' && <Resource state={audit} empty={<Empty title="No audit records yet">Role, membership and project changes will appear here.</Empty>}>
        {entries => <div className="table-wrap"><table className="data-table">
          <caption className="sr-only">Security audit log, newest first</caption>
          <thead><tr><th scope="col">When</th><th scope="col">Admin</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Detail</th></tr></thead>
          <tbody>{entries.map(entry => <tr key={entry.id}><td>{formatDateTime(entry.occurredAt)}</td><td>{entry.actorLabel}</td><td>{actionLabels[entry.action] || entry.action}</td>
            <td>{entry.targetLabel}</td><td>{entry.detailLabel || '—'}</td></tr>)}</tbody>
        </table></div>}
      </Resource>}
    </section>
  </>
}

function PendingList({ users, busy, onApprove, onDeny }) {
  const [choice, setChoice] = useState({})
  return <ul className="row-list" aria-label="Pending sign-ups">
    {users.map(user => <li key={user.id} className="row-item">
      <div><strong>{user.displayName || 'No name'}</strong><span>{user.email} · signed up {formatDateTime(user.createdAt)}</span></div>
      <div className="row-actions">
        <label className="sr-only" htmlFor={'approve-role-' + user.id}>Role for {user.displayName || user.email}</label>
        <select id={'approve-role-' + user.id} value={choice[user.id] || 'contractor'} onChange={event => setChoice(current => ({ ...current, [user.id]: event.target.value }))} disabled={Boolean(busy)}>
          <option value="contractor">Contractor</option><option value="project_manager">Project Manager</option><option value="admin">Admin</option>
        </select>
        <button className="button primary" disabled={Boolean(busy)} onClick={() => onApprove(user, choice[user.id] || 'contractor')}>Approve</button>
        <button className="button danger" disabled={Boolean(busy)} onClick={() => onDeny(user)}>Deny</button>
      </div>
    </li>)}
  </ul>
}

function UsersTable({ users, me, busy, onRole, onActive }) {
  return <div className="table-wrap"><table className="data-table">
    <caption className="sr-only">All users</caption>
    <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Access</th></tr></thead>
    <tbody>{users.map(user => {
      const self = user.id === me?.id
      return <tr key={user.id}>
        <td>{user.displayName || '—'}{self && <span className="muted"> (you)</span>}</td><td>{user.email}</td>
        <td><label className="sr-only" htmlFor={'role-' + user.id}>Role for {user.displayName || user.email}</label>
          <select id={'role-' + user.id} value={user.role || 'pending'} disabled={self || Boolean(busy)} title={self ? 'Admins cannot change their own role' : undefined}
            onChange={event => onRole(user, event.target.value)}>
            {Object.entries(allRoleLabels).map(([value, label]) => <option key={value} value={value}>{label === 'Pending' ? 'No role assigned (Pending)' : label}</option>)}
          </select></td>
        <td>{self ? <span className="muted">Active</span> : <button className="button secondary" disabled={Boolean(busy)} onClick={() => onActive(user, !user.isActive)}>{user.isActive ? 'Deactivate' : 'Reactivate'}</button>}</td>
      </tr>
    })}</tbody>
  </table></div>
}

function ProjectsAdmin({ projects, users, me, busy, run, confirm }) {
  const [form, setForm] = useState({ name: '', timezone: 'America/New_York', managerId: '' })
  const [nameError, setNameError] = useState(null)
  const [open, setOpen] = useState(null)
  const [addUser, setAddUser] = useState('')
  const managers = users.filter(user => user.role === 'project_manager' && user.isActive)
  const byId = useMemo(() => new Map(users.map(user => [user.id, user])), [users])

  async function create(event) {
    event.preventDefault()
    const problem = projectNameError(form.name)
    setNameError(problem)
    if (problem) return
    await run('create', () => api('/admin/projects', { method: 'POST', body: { name: form.name.trim(), timezone: form.timezone, managerId: form.managerId || null } }), `Project “${form.name.trim()}” created. You were added as a member.`)
    setForm({ name: '', timezone: form.timezone, managerId: '' })
  }

  return <>
    <h2>Create project</h2>
    <form className="inline-form" onSubmit={create} noValidate>
      <Field id="project-name" label="Project name" error={nameError}>
        <input {...fieldProps('project-name', nameError)} maxLength={limits.projectName} value={form.name} disabled={busy === 'create'} onChange={event => { setForm({ ...form, name: event.target.value }); setNameError(null) }} />
      </Field>
      <Field id="project-timezone" label="Project time zone">
        <select id="project-timezone" value={form.timezone} onChange={event => setForm({ ...form, timezone: event.target.value })}>{timezones.map(zone => <option key={zone}>{zone}</option>)}</select>
      </Field>
      <Field id="project-manager" label="Project Manager (optional)">
        <select id="project-manager" value={form.managerId} onChange={event => setForm({ ...form, managerId: event.target.value })}>
          <option value="">None</option>{managers.map(user => <option key={user.id} value={user.id}>{user.displayName || user.email}</option>)}
        </select>
      </Field>
      <button className="button primary" disabled={busy === 'create'}>{busy === 'create' ? 'Creating…' : 'Create project'}</button>
    </form>
    <h2>Projects</h2>
    <Resource state={projects} empty={<Empty title="No projects yet">Create the first project above.</Empty>}>
      {list => <ul className="row-list" aria-label="Projects">{list.map(project => {
        const members = project.memberIds.map(id => byId.get(id)).filter(Boolean)
        const candidates = users.filter(user => user.isActive && ['admin', 'project_manager', 'contractor'].includes(user.role) && !project.memberIds.includes(user.id))
        const expanded = open === project.id
        return <li key={project.id} className="row-item stacked">
          <div className="row-head">
            <div><strong>{project.name}</strong><span>{project.archived ? 'Archived · read-only' : 'Active'} · {project.timezone} · {members.length} {members.length === 1 ? 'member' : 'members'}</span></div>
            <div className="row-actions">
              <button className="button secondary" aria-expanded={expanded} aria-controls={'members-' + project.id} onClick={() => { setOpen(expanded ? null : project.id); setAddUser('') }}>{expanded ? 'Hide members' : 'Manage members'}</button>
              <button className="button secondary" disabled={Boolean(busy)} onClick={async () => {
                if (!project.archived && !await confirm({ title: 'Archive project?', message: `${project.name} becomes read-only for everyone. You can restore it later.`, action: 'Archive' })) return
                await run('archive-' + project.id, () => api('/admin/projects/' + project.id, { method: 'PATCH', body: { archived: !project.archived } }), project.archived ? 'Project restored.' : 'Project archived.')
              }}>{project.archived ? 'Restore' : 'Archive'}</button>
            </div>
          </div>
          {expanded && <div id={'members-' + project.id} className="members-panel">
            {members.length ? <ul className="member-list" aria-label={'Members of ' + project.name}>{members.map(user => <li key={user.id}>
              <span>{user.displayName || user.email} · {allRoleLabels[user.role] || 'No role'}</span>
              {user.id !== me?.id && <button className="button secondary" disabled={Boolean(busy)} onClick={async () => {
                if (await confirm({ title: 'Remove member?', message: `Remove ${user.displayName || user.email} from ${project.name}? They lose access to its drawings, tickets and documents.`, action: 'Remove', danger: true }))
                  await run('remove-' + user.id, () => api('/admin/projects/' + project.id + '/members/' + user.id, { method: 'DELETE' }), 'Member removed.')
              }}>Remove</button>}
            </li>)}</ul> : <p className="muted">No members.</p>}
            {!project.archived && <div className="inline-form">
              <Field id={'add-member-' + project.id} label="Member to add">
                <select id={'add-member-' + project.id} value={addUser} onChange={event => setAddUser(event.target.value)}>
                  <option value="">{candidates.length ? 'Select an active user' : 'All active users are members'}</option>
                  {candidates.map(user => <option key={user.id} value={user.id}>{user.displayName || user.email} · {allRoleLabels[user.role]}</option>)}
                </select>
              </Field>
              <button className="button primary" disabled={!addUser || Boolean(busy)} onClick={async () => { await run('add', () => api('/admin/projects/' + project.id + '/members', { method: 'POST', body: { userId: addUser } }), 'Member added.'); setAddUser('') }}>Add member</button>
            </div>}
            <p className="form-hint">Admins cannot remove themselves. Removing a member asks for confirmation first.</p>
          </div>}
        </li>
      })}</ul>}
    </Resource>
  </>
}
