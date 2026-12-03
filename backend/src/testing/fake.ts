// In-memory Gateway used by route tests. It mimics the database rules loosely;
// the routes under test must enforce permissions on their own.
import type { Server } from 'node:http'
import assert from 'node:assert/strict'
import { createApp } from '../app.js'
import { ApiError, type Actor, type AdminRole, type AuditEntry, type DocumentItem, type Gateway, type Markup, type NotificationItem, type MediaItem, type Me, type TicketActivity, type Revision, type Role, type Sheet, type Ticket } from '../contracts.js'

export const ids = {
  admin: '10000000-0000-4000-8000-000000000001', manager: '10000000-0000-4000-8000-000000000002',
  contractor: '10000000-0000-4000-8000-000000000003', peer: '10000000-0000-4000-8000-000000000004',
  outsider: '10000000-0000-4000-8000-000000000005', pending: '10000000-0000-4000-8000-000000000006',
  denied: '10000000-0000-4000-8000-000000000007',
  project: '20000000-0000-4000-8000-000000000001', otherProject: '20000000-0000-4000-8000-000000000002', archived: '20000000-0000-4000-8000-000000000003',
  drawing: '30000000-0000-4000-8000-000000000001', otherDrawing: '30000000-0000-4000-8000-000000000002', archivedDrawing: '30000000-0000-4000-8000-000000000003', revision: '40000000-0000-4000-8000-000000000001',
  otherRevision: '40000000-0000-4000-8000-000000000002', archivedRevision: '40000000-0000-4000-8000-000000000003',
  ticket: '50000000-0000-4000-8000-000000000001', unassigned: '50000000-0000-4000-8000-000000000002',
}
export const origin = 'http://127.0.0.1:5173'

export interface FakeUser { id: string; email: string; displayName: string; role: Role | null; status: Me['status']; password?: string }

type FakeSheet = Omit<Sheet, 'revisions'>
export class FakeStore {
  writes = 0
  raceNextUpdate = false
  users = new Map<string, FakeUser>([
    ['admin', { id: ids.admin, email: 'admin@example.test', displayName: 'Ada Admin', role: 'admin', status: 'active' }],
    ['manager', { id: ids.manager, email: 'manager@example.test', displayName: 'Max Manager', role: 'project_manager', status: 'active', password: 'test-only-password' }],
    ['contractor', { id: ids.contractor, email: 'contractor@example.test', displayName: 'Cam Contractor', role: 'contractor', status: 'active' }],
    ['peer', { id: ids.peer, email: 'peer@example.test', displayName: 'Pat Peer', role: 'contractor', status: 'active' }],
    ['outsider', { id: ids.outsider, email: 'outsider@example.test', displayName: 'Olive Outsider', role: 'project_manager', status: 'active' }],
    ['pending', { id: ids.pending, email: 'pending@example.test', displayName: 'Pen Ding', role: null, status: 'pending' }],
    ['denied', { id: ids.denied, email: 'denied@example.test', displayName: 'Dee Nied', role: null, status: 'denied' }],
  ])
  projects = new Map([
    [ids.project, { id: ids.project, name: 'Harbor House', timezone: 'America/New_York', archived: false }],
    [ids.otherProject, { id: ids.otherProject, name: 'Other Site', timezone: 'America/Chicago', archived: false }],
    [ids.archived, { id: ids.archived, name: 'Old Job', timezone: 'America/New_York', archived: true }],
  ])
  memberships = new Set<string>([
    ...['admin', 'manager', 'contractor', 'peer'].map(user => ids.project + ':' + this.users.get(user)!.id),
    ids.archived + ':' + ids.manager, ids.archived + ':' + ids.contractor, ids.otherProject + ':' + ids.outsider,
  ])
  revisions = new Map<string, Revision>([
    [ids.revision, { id: ids.revision, drawingId: ids.drawing, projectId: ids.project, revisionNo: 1, pageCount: 2, mimeType: 'application/pdf', storageKey: 'k1', sizeBytes: 100 }],
    [ids.otherRevision, { id: ids.otherRevision, drawingId: ids.otherDrawing, projectId: ids.otherProject, revisionNo: 1, pageCount: 1, mimeType: 'application/pdf', storageKey: 'k2', sizeBytes: 100 }],
    [ids.archivedRevision, { id: ids.archivedRevision, drawingId: ids.archivedDrawing, projectId: ids.archived, revisionNo: 1, pageCount: 1, mimeType: 'application/pdf', storageKey: 'k3', sizeBytes: 100 }],
  ])
  tickets = new Map<string, Ticket>()
  passwords: { token: string; password: string }[] = []
  resetEmails: string[] = []
  redirects: string[] = []
  audit: AuditEntry[] = []
  failNextRevision = false
  markups: Markup[] = []
  media: MediaItem[] = []
  failNextMedia = false
  documents: DocumentItem[] = []
  notifications: (NotificationItem & { userId: string })[] = []
  activity: (TicketActivity & { ticketId: string })[] = []
  objects = new Map<string, { bytes: Buffer; contentType: string }>()
  sheets = new Map<string, FakeSheet>([
    [ids.drawing, { id: ids.drawing, projectId: ids.project, title: 'Level 01 Floor Plan', sheetNumber: 'A-101', discipline: 'Architectural', createdAt: '2026-11-01T00:00:00Z' }],
    [ids.otherDrawing, { id: ids.otherDrawing, projectId: ids.otherProject, title: 'Other', sheetNumber: 'S-1', discipline: 'Structural', createdAt: '2026-11-01T00:00:00Z' }],
    [ids.archivedDrawing, { id: ids.archivedDrawing, projectId: ids.archived, title: 'Old', sheetNumber: '', discipline: 'General', createdAt: '2026-11-01T00:00:00Z' }],
  ])

  constructor() {
    const base = { revision_id: ids.revision, project_id: ids.project, drawing_id: ids.drawing, sheet_title: 'Level 01', sheet_number: 'A-101', page_no: 1, x_norm: 0.2, y_norm: 0.5, description: 'Door hinge', status: 'open' as const, creator_id: ids.manager, due_date: null, comments: [] }
    this.tickets.set(ids.ticket, { ...base, id: ids.ticket, title: 'Repair door', assignee_id: ids.contractor, assignee_label: 'Cam Contractor' })
    this.tickets.set(ids.unassigned, { ...base, id: ids.unassigned, title: 'Paint wall', assignee_id: null, assignee_label: null })
  }
  user(token: string) {
    const user = this.users.get(token)
    if (!user) throw new ApiError(401, 'Your session expired. Sign in again')
    return user
  }
  revoke(user: string, project = ids.project) { this.memberships.delete(project + ':' + this.users.get(user)!.id) }
}

function adminRole(user: FakeUser): AdminRole | null {
  return user.status === 'pending' ? 'pending' : user.status === 'denied' ? 'denied' : user.role
}

export function fakeGateway(store: FakeStore): Gateway {
  const byId = (userId: string) => [...store.users.values()].find(user => user.id === userId)
  const audit = (token: string, action: string, targetType: 'user' | 'project', targetId: string, detail: string | null = null) =>
    store.audit.unshift({ id: 'a' + store.audit.length, actorId: store.user(token).id, action, targetType, targetId, detail, occurredAt: new Date().toISOString() })
  const sheetOf = (sheet: FakeSheet): Sheet => ({ ...sheet, revisions: [...store.revisions.values()].filter(revision => revision.drawingId === sheet.id)
    .map(revision => ({ id: revision.id, revisionNo: revision.revisionNo, pageCount: revision.pageCount, mimeType: revision.mimeType, sizeBytes: revision.sizeBytes, createdAt: '2026-11-01T00:00:00Z', uploadedBy: ids.manager }))
    .sort((a, b) => b.revisionNo - a.revisionNo) })
  return {
    async downloadObject(_token, bucket, path) { const item = store.objects.get(bucket + '/' + path); if (!item) throw new ApiError(404, 'missing'); return item.bytes },
    async listDocuments(_token, projectId) { return store.documents.filter(item => item.projectId === projectId) },
    async findDocument(_token, documentId) { return store.documents.find(item => item.id === documentId) || null },
    async createDocument(_token, input) {
      assert.ok(store.objects.has('documents/' + input.storageKey), 'document file must be stored first')
      const item = { ...input, uploaderLabel: byId(input.uploadedBy)?.displayName || '', createdAt: 'now' }
      store.documents.push(item); store.writes++
      return item
    },
    async deleteDocument(_token, documentId) { store.documents = store.documents.filter(item => item.id !== documentId); store.writes++ },
    async listNotifications(_token, userId, limit) { return store.notifications.filter(item => item.userId === userId).slice(0, limit).map(({ userId: _user, ...item }) => item) },
    async unreadCount(_token, userId) { return store.notifications.filter(item => item.userId === userId && !item.readAt).length },
    async markRead(_token, userId, markIds) {
      let marked = 0
      for (const item of store.notifications) if (item.userId === userId && !item.readAt && (!markIds || markIds.includes(item.id))) { item.readAt = 'now'; marked++ }
      return marked
    },
    async projectPeople(_token, projectId) {
      return [...store.users.values()].filter(user => store.memberships.has(projectId + ':' + user.id) && user.status === 'active' && user.role)
        .map(user => ({ id: user.id, displayName: user.displayName, role: user.role! }))
    },
    async listProjectTickets(_token, projectId) { return [...store.tickets.values()].filter(ticket => ticket.project_id === projectId).map(ticket => structuredClone(ticket)) },
    async listAssigned(_token, userId) { return [...store.tickets.values()].filter(ticket => ticket.assignee_id === userId).map(ticket => structuredClone(ticket)) },
    async listActivity(_token, ticketId) { return store.activity.filter(entry => entry.ticketId === ticketId).map(({ ticketId: _ticket, ...entry }) => entry) },
    async listMedia(_token, ticketId) { return store.media.filter(item => item.ticketId === ticketId) },
    async findMedia(_token, mediaId) { return store.media.find(item => item.id === mediaId) || null },
    async createMedia(_token, input) {
      for (const key of [input.storageKey, input.thumbnailKey].filter(Boolean)) assert.ok(store.objects.has('media/' + key), 'media file must be stored first')
      if (store.failNextMedia) { store.failNextMedia = false; throw new ApiError(403, 'You do not have permission to make this change.') }
      const item = { ...input, uploaderLabel: byId(input.uploadedBy)?.displayName || 'Project participant', createdAt: 'now' }
      store.media.push(item); store.writes++
      return item
    },
    async listMarkups(_token, revisionId) { return store.markups.filter(markup => markup.revisionId === revisionId) },
    async findMarkup(_token, markupId) { return store.markups.find(markup => markup.id === markupId) || null },
    async createMarkup(_token, input) {
      const markup = { ...input, id: '80000000-0000-4000-8000-' + String(store.markups.length + 1).padStart(12, '0'), createdAt: 'now' }
      store.markups.push(markup); store.writes++
      return markup
    },
    async deleteMarkup(_token, markupId) { store.markups = store.markups.filter(markup => markup.id !== markupId); store.writes++ },
    async listSheets(_token, projectId) { return [...store.sheets.values()].filter(sheet => sheet.projectId === projectId).map(sheetOf) },
    async sheet(_token, sheetId) { const sheet = store.sheets.get(sheetId); return sheet ? sheetOf(sheet) : null },
    async createSheet(_token, input) {
      if ([...store.sheets.values()].some(sheet => sheet.projectId === input.projectId && input.sheetNumber && sheet.sheetNumber === input.sheetNumber)) throw new ApiError(409, 'Another sheet in this project already uses that sheet number.')
      const sheet = { ...input, id: '30000000-0000-4000-8000-' + String(100 + store.sheets.size).padStart(12, '0'), createdAt: '2026-11-02T00:00:00Z' }
      store.sheets.set(sheet.id, sheet); store.writes++
      return sheetOf(sheet)
    },
    async createRevision(_token, input) {
      if (store.failNextRevision) { store.failNextRevision = false; throw new ApiError(403, 'You do not have permission to make this change.') }
      assert.ok(store.objects.has('drawings/' + input.storageKey), 'file must be stored before the revision row')
      const sheet = store.sheets.get(input.drawingId)!
      const revisionNo = Math.max(0, ...[...store.revisions.values()].filter(item => item.drawingId === input.drawingId).map(item => item.revisionNo)) + 1
      const revision: Revision = { id: '40000000-0000-4000-8000-' + String(100 + store.revisions.size).padStart(12, '0'), drawingId: input.drawingId, projectId: sheet.projectId,
        revisionNo, pageCount: input.pageCount, mimeType: input.mimeType, storageKey: input.storageKey, sizeBytes: input.sizeBytes }
      store.revisions.set(revision.id, revision); store.writes++
      return { id: revision.id, revisionNo, pageCount: revision.pageCount, mimeType: revision.mimeType, sizeBytes: revision.sizeBytes, createdAt: 'now', uploadedBy: input.uploadedBy }
    },
    async uploadObject(_token, bucket, path, bytes, contentType) { store.objects.set(bucket + '/' + path, { bytes, contentType }); store.writes++ },
    async removeObject(_token, bucket, path) { store.objects.delete(bucket + '/' + path) },
    async signedUrl(_token, bucket, path, seconds, downloadName) { return `https://storage.test/${bucket}/${path}?expires=${seconds}${downloadName ? '&download=' + encodeURIComponent(downloadName) : ''}` },
    async adminListUsers() {
      return [...store.users.values()].map(user => ({ id: user.id, email: user.email, displayName: user.displayName, role: adminRole(user), isActive: user.status !== 'inactive', createdAt: '2026-11-01T00:00:00Z' }))
    },
    async adminSetRole(token, userId, role) {
      const user = byId(userId)!
      user.role = role === 'pending' || role === 'denied' ? null : role
      user.status = role === 'pending' ? 'pending' : role === 'denied' ? 'denied' : 'active'
      store.writes++; audit(token, 'ROLE_ASSIGNED', 'user', userId, role)
    },
    async adminSetActive(token, userId, active) {
      const user = byId(userId)!
      user.status = active ? (user.role ? 'active' : 'pending') : 'inactive'
      store.writes++; audit(token, active ? 'USER_REACTIVATED' : 'USER_DEACTIVATED', 'user', userId)
    },
    async adminListProjects() {
      return [...store.projects.values()].map(project => ({ ...project, managerId: null, createdAt: '2026-11-01T00:00:00Z',
        memberIds: [...store.memberships].filter(key => key.startsWith(project.id + ':')).map(key => key.split(':')[1]) }))
    },
    async adminCreateProject(token, input) {
      const project = { id: '20000000-0000-4000-8000-' + String(100 + store.projects.size).padStart(12, '0'), name: input.name, timezone: input.timezone, archived: false }
      store.projects.set(project.id, project)
      store.memberships.add(project.id + ':' + store.user(token).id)
      if (input.managerId) store.memberships.add(project.id + ':' + input.managerId)
      store.writes++; audit(token, 'PROJECT_CREATED', 'project', project.id, project.name)
      return project
    },
    async adminSetArchived(token, projectId, archived) {
      store.projects.get(projectId)!.archived = archived
      store.writes++; audit(token, archived ? 'PROJECT_ARCHIVED' : 'PROJECT_RESTORED', 'project', projectId)
    },
    async adminAddMember(token, projectId, userId) { store.memberships.add(projectId + ':' + userId); store.writes++; audit(token, 'MEMBER_ADDED', 'project', projectId, userId) },
    async adminRemoveMember(token, projectId, userId) { store.memberships.delete(projectId + ':' + userId); store.writes++; audit(token, 'MEMBER_REMOVED', 'project', projectId, userId) },
    async adminAudit(_token, limit) { return store.audit.slice(0, limit) },
    async signIn(email, password) {
      const entry = [...store.users.entries()].find(([, user]) => user.email === email && user.password && user.password === password)
      if (!entry) throw new ApiError(401, 'Incorrect email or password.')
      return { token: entry[0], expiresAt: Date.now() + 60000 }
    },
    async signUp(email, password, displayName, redirectTo) {
      store.redirects.push(redirectTo)
      if ([...store.users.values()].some(user => user.email === email)) throw new ApiError(409, 'An account with this email already exists.')
      const token = 'new-' + store.users.size
      store.users.set(token, { id: '60000000-0000-4000-8000-' + String(store.users.size).padStart(12, '0'), email, displayName, role: null, status: 'pending', password })
      return email.startsWith('confirm') ? { confirmationRequired: true } : { confirmationRequired: false, session: { token, expiresAt: Date.now() + 60000 } }
    },
    async requestPasswordReset(email, redirectTo) { store.resetEmails.push(email); store.redirects.push(redirectTo) },
    async setPassword(token, password) {
      if (token.startsWith('expired')) throw new ApiError(401, 'This link or session has expired. Request a new reset link or sign in again.')
      store.passwords.push({ token, password })
    },
    async me(token) { const { password: _password, ...user } = store.user(token); return user },
    async updateDisplayName(token, userId, displayName) {
      const user = store.user(token)
      assert.equal(user.id, userId); user.displayName = displayName; store.writes++
    },
    async authenticate(token) {
      const user = store.user(token)
      if (user.status !== 'active' || !user.role) throw new ApiError(403, user.status === 'pending' ? 'Your account is waiting for an Admin to approve access' : 'Application access is not provisioned')
      const actor: Actor = { id: user.id, email: user.email, displayName: user.displayName, role: user.role, projects: Object.create(null) }
      for (const project of store.projects.values()) if (store.memberships.has(project.id + ':' + user.id)) actor.projects[project.id] = { name: project.name, timezone: project.timezone, archived: project.archived }
      return actor
    },
    async listProjects(token) {
      const user = store.user(token)
      return [...store.projects.values()].filter(project => store.memberships.has(project.id + ':' + user.id))
    },
    async revision(_token, id) { return store.revisions.get(id) || null },
    async list(_token, revision) { return [...store.tickets.values()].filter(ticket => ticket.revision_id === revision).map(ticket => structuredClone(ticket)) },
    async find(_token, id) { const ticket = store.tickets.get(id); return ticket ? structuredClone(ticket) : null },
    async create(_token, input, author) {
      const revision = store.revisions.get(input.revision_id)!
      const ticket: Ticket = { ...input, id: '50000000-0000-4000-8000-' + String(100 + store.tickets.size).padStart(12, '0'), project_id: revision.projectId, drawing_id: revision.drawingId,
        sheet_title: 'Level 01', sheet_number: 'A-101', status: 'open', creator_id: author, assignee_label: null, comments: [] }
      ticket.assignee_label = ticket.assignee_id ? byId(ticket.assignee_id)?.displayName || null : null
      store.tickets.set(ticket.id, ticket); store.writes++
      store.activity.push({ ticketId: ticket.id, id: 'act' + store.activity.length, actor_id: author, actor_label: byId(author)?.displayName || '', old_status: null, new_status: 'open', occurred_at: 'now' })
      return structuredClone(ticket)
    },
    async update(_token, previous, patch) {
      const current = store.tickets.get(previous.id)!
      if (store.raceNextUpdate) { store.raceNextUpdate = false; current.status = 'closed'; throw new ApiError(409, 'Ticket changed. Reload the ticket before trying again') }
      assert.equal(previous.status, current.status)
      if (patch.status && patch.status !== current.status) store.activity.push({ ticketId: current.id, id: 'act' + store.activity.length, actor_id: store.user(_token).id, actor_label: store.user(_token).displayName, old_status: current.status, new_status: patch.status, occurred_at: 'now' })
      Object.assign(current, patch); store.writes++
      if ('assignee_id' in patch) current.assignee_label = current.assignee_id ? byId(current.assignee_id)?.displayName || null : null
      return structuredClone(current)
    },
    async comment(_token, ticket, text, author, role) {
      const comment = { id: '70000000-0000-4000-8000-' + String(store.writes).padStart(12, '0'), text, author_id: author, author_role: role, author_label: 'Test participant' }
      store.tickets.get(ticket.id)!.comments.push(comment); store.writes++
      return comment
    },
  }
}

export interface Harness {
  store: FakeStore
  request(path: string, as?: string, method?: string, data?: unknown, headers?: Record<string, string>): Promise<{ response: Response; json: any }> // eslint-disable-line @typescript-eslint/no-explicit-any
  raw(path: string, init: RequestInit): Promise<Response>
  close(): Promise<void>
}

// Starts the real Express app on a random port with the fake gateway.
export async function harness(customize?: (gateway: Gateway, store: FakeStore) => Gateway): Promise<Harness> {
  const store = new FakeStore()
  const base = fakeGateway(store)
  const gateway = customize ? customize(base, store) : base
  const server: Server = await new Promise(resolve => { const listening = createApp(gateway, { origin, secureCookies: true }).listen(0, '127.0.0.1', () => resolve(listening)) })
  const address = server.address(); assert.ok(address && typeof address !== 'string')
  const url = 'http://127.0.0.1:' + address.port
  return {
    store,
    async request(path, as, method = 'GET', data, headers = {}) {
      const response = await fetch(url + path, { method,
        headers: { ...(as ? { authorization: 'Bearer ' + as } : {}), ...(data !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
        body: data !== undefined ? JSON.stringify(data) : undefined })
      const type = response.headers.get('content-type') || ''
      return { response, json: type.includes('json') ? await response.json() : await response.arrayBuffer() }
    },
    raw: (path, init) => fetch(url + path, init),
    close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  }
}
