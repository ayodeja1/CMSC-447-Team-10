import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import { useCrumbs, useShell } from '../layout/AppLayout.jsx'
import { Empty, formatDateTime, Notice, PageHeader, Resource, useResource } from '../ui.jsx'

const kindLabels = { ticket_assigned: 'Assigned to you', status_changed: 'Status change', comment_added: 'New comment', account_approved: 'Account approved' }

export function notificationLink(item) {
  if (item.ticketId && item.projectId) return `/projects/${item.projectId}/tickets/${item.ticketId}`
  return item.kind === 'account_approved' ? '/projects' : null
}

export default function NotificationsPage() {
  useCrumbs([{ label: 'Notifications' }])
  const { refreshUnread } = useShell()
  const list = useResource(async () => (await api('/notifications')).notifications, [])
  const [filter, setFilter] = useState('all')
  const [notice, setNotice] = useState({ kind: 'status', text: '' })
  const unread = (list.data || []).filter(item => !item.readAt).length

  async function markRead(body) {
    try {
      await api('/notifications/read', { method: 'POST', body })
      const ids = body.ids ? new Set(body.ids) : null
      list.setData(items => items.map(item => !item.readAt && (!ids || ids.has(item.id)) ? { ...item, readAt: new Date().toISOString() } : item))
      await refreshUnread()
    } catch (failure) { setNotice({ kind: 'error', text: failure.message }) }
  }
  const shown = (list.data || []).filter(item => filter === 'all' || !item.readAt)

  return <>
    <PageHeader eyebrow="INBOX" title="Notifications" description={list.data ? `${unread} unread · newest first` : 'Assignments, status changes, comments and account updates.'}
      actions={unread > 0 && <button className="button secondary" onClick={() => markRead({ all: true })}>Mark all as read</button>} />
    <div className="segmented" role="group" aria-label="Show">
      {[['all', 'All'], ['unread', 'Unread']].map(([value, label]) => <button key={value} className="button secondary" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
    </div>
    <Notice kind={notice.kind}>{notice.text}</Notice>
    <Resource state={list} isEmpty={() => !shown.length} empty={<Empty title={filter === 'unread' ? 'You are all caught up' : 'No notifications yet'}>You are notified when a ticket is assigned to you, a ticket you work on changes status or gets a comment, and when your account is approved.</Empty>}>
      {() => <ul className="row-list notification-list" aria-label="Notifications">{shown.map(item => {
        const link = notificationLink(item)
        return <li key={item.id} className={'row-item' + (item.readAt ? '' : ' unread')}>
          <div><strong>{!item.readAt && <span className="unread-dot" aria-label="Unread" />}{kindLabels[item.kind] || 'Update'}</strong>
            <span>{item.message} · {formatDateTime(item.createdAt)}</span></div>
          <div className="row-actions">
            {link && <Link className="button secondary" to={link} onClick={() => { if (!item.readAt) void markRead({ ids: [item.id] }) }}>Open</Link>}
            {!item.readAt && <button className="button secondary" onClick={() => markRead({ ids: [item.id] })}>Mark as read</button>}
          </div>
        </li>
      })}</ul>}
    </Resource>
  </>
}
