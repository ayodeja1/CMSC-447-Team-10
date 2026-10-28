import { createClient } from '@supabase/supabase-js'
import { storageTicketStatuses, type TicketRole, type TicketStatus } from '../../shared/ticketPolicy.mjs'
import { ApiError, uuidPattern, type Actor, type Gateway, type Ticket, type TicketComment } from './contracts.js'

export function roleFromName(name: unknown): TicketRole | null {
  if (name === 'Contractor') return 'contractor'
  if (name === 'Project Manager') return 'project_manager'
  if (name === 'Admin') return 'admin'
  return null
}
function configuredClient(token?: string) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key || key.startsWith('sb_secret_')) throw new ApiError(503, 'Account service is not configured')
  try {
    const payload = JSON.parse(Buffer.from(key.split('.')[1] || '', 'base64url').toString())
    if (payload.role === 'service_role') throw new ApiError(503, 'Account service requires a publishable key')
  } catch (error) { if (error instanceof ApiError) throw error }
  return createClient(url, key, {
    global: token ? { headers: { Authorization: 'Bearer ' + token } } : undefined,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}
function databaseError(error: { code?: string } | null): void {
  if (!error) return
  if (error.code === '42501') throw new ApiError(403, 'Drawing access denied')
  if (['23514', '23502', '22001', '22P02'].includes(error.code || '')) throw new ApiError(400, 'Invalid ticket information')
  if (error.code === '23503') throw new ApiError(409, 'The drawing or ticket is no longer available')
  throw new ApiError(503, 'Ticket storage is unavailable')
}
function storageReady() {
  if (process.env.TICKET_AUTHORIZATION_READY !== 'true') throw new ApiError(503, 'Saved tickets are awaiting database permission setup')
}
const selection = 'ticket_id,revision_id,page_no,x_norm,y_norm,title,description,status,creator_id,assignee_id,comments:comments!comments_ticket_id_fkey(comment_id,body,author_id,created_at,author:users!comments_author_id_fkey(display_name))'
type RawComment = { comment_id: string; body: string; author_id: string; created_at?: string; author?: { display_name?: string } | null }
function rowComment(row: RawComment, role?: TicketRole): TicketComment {
  return { id: row.comment_id, text: row.body, author_id: row.author_id, author_role: role || null,
    author_label: row.author?.display_name || 'Project participant', created_at: row.created_at }
}
function rowTicket(data: unknown): Ticket {
  const row = data as Omit<Ticket, 'id' | 'comments' | 'status'> & { ticket_id: string; status: string; comments?: RawComment[] }
  const status = Object.entries(storageTicketStatuses).find(([, stored]) => stored === row.status)?.[0] as TicketStatus | undefined
  if (!status) throw new ApiError(502, 'Unrecognized saved ticket status')
  const comments = (row.comments || []).map(item => rowComment(item)).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || '') || a.id.localeCompare(b.id))
  return { id: row.ticket_id, revision_id: row.revision_id, page_no: row.page_no, x_norm: Number(row.x_norm), y_norm: Number(row.y_norm),
    title: row.title, description: row.description, status, creator_id: row.creator_id, assignee_id: row.assignee_id, comments }
}
export const supabaseGateway: Gateway = {
  async signIn(email, password) {
    const { data, error } = await configuredClient().auth.signInWithPassword({ email, password })
    if (error && (!error.status || error.status >= 500)) throw new ApiError(503, 'Account service is unavailable')
    if (error?.status === 429) throw new ApiError(429, 'Too many sign-in attempts. Try again later')
    if (error || !data.session) throw new ApiError(401, 'Email or password is incorrect')
    return { token: data.session.access_token, expiresAt: (data.session.expires_at || 0) * 1000 }
  },
  async authenticate(token) {
    const client = configuredClient(token)
    const { data, error } = await client.auth.getUser(token)
    if (error && (!error.status || error.status >= 500)) throw new ApiError(503, 'Account service is unavailable')
    if (error || !data.user) throw new ApiError(401, 'Your session expired. Sign in again')
    storageReady()
    // Use current application tables, not JWT/user-editable metadata. Even an
    // Admin must have project membership; there is no global membership bypass.
    const profile = await client.from('users').select('user_id,is_active,role:roles!users_role_id_fkey(name)').eq('user_id', data.user.id).maybeSingle()
    databaseError(profile.error)
    const raw = profile.data as unknown as { user_id: string; is_active: boolean; role: { name: string } | null } | null
    const role = roleFromName(raw?.role?.name)
    if (!raw || raw.user_id !== data.user.id || raw.is_active !== true || !role) throw new ApiError(403, 'Application access is not provisioned')
    const actor: Actor = { id: data.user.id, roles: Object.create(null), labels: Object.create(null), pageCounts: Object.create(null) }
    const membership = await client.from('project_memberships').select('project_id').eq('user_id', actor.id)
    databaseError(membership.error)
    const projects = (membership.data || []).map(item => item.project_id as string)
    if (!projects.length) return actor
    if (projects.some(id => !uuidPattern.test(id))) throw new ApiError(502, 'Invalid project membership')
    const drawings = await client.from('drawings').select('drawing_id,project_id,title').in('project_id', projects)
    databaseError(drawings.error)
    const drawingMap = new Map((drawings.data || []).filter(item => projects.includes(item.project_id)).map(item => [item.drawing_id as string, item]))
    if (!drawingMap.size) return actor
    const revisions = await client.from('drawing_revisions').select('revision_id,drawing_id,revision_no,page_count').in('drawing_id', [...drawingMap.keys()])
    databaseError(revisions.error)
    for (const revision of revisions.data || []) {
      const drawing = drawingMap.get(revision.drawing_id)
      if (!drawing || !uuidPattern.test(revision.revision_id) || !Number.isInteger(revision.page_count) || revision.page_count < 1) throw new ApiError(502, 'Invalid drawing revision')
      const id = String(revision.revision_id).toLowerCase()
      actor.roles[id] = role
      actor.labels[id] = String(drawing.title) + ' · Revision ' + revision.revision_no
      actor.pageCounts[id] = revision.page_count
    }
    return actor
  },
  async list(token, revision, assignee) {
    storageReady()
    let query = configuredClient(token).from('tickets').select(selection).eq('revision_id', revision)
    if (assignee) query = query.eq('assignee_id', assignee)
    const { data, error } = await query.order('created_at').order('ticket_id').limit(501)
    databaseError(error)
    if ((data?.length || 0) > 500) throw new ApiError(413, 'This drawing needs paginated ticket loading')
    return (data || []).map(rowTicket)
  },
  async find(token, id) {
    storageReady()
    const { data, error } = await configuredClient(token).from('tickets').select(selection).eq('ticket_id', id).maybeSingle()
    databaseError(error)
    return data ? rowTicket(data) : null
  },
  async create(token, input, author) {
    storageReady()
    const { data, error } = await configuredClient(token).from('tickets')
      .insert({ ...input, creator_id: author, status: storageTicketStatuses.open }).select(selection).single()
    databaseError(error)
    return rowTicket(data)
  },
  async update(token, ticket, patch) {
    storageReady()
    const stored = { ...patch, ...(patch.status ? { status: storageTicketStatuses[patch.status] } : {}) }
    const { data, error } = await configuredClient(token).from('tickets').update(stored)
      .eq('ticket_id', ticket.id).eq('revision_id', ticket.revision_id).eq('status', storageTicketStatuses[ticket.status]).select(selection).maybeSingle()
    databaseError(error)
    if (!data) throw new ApiError(409, 'Ticket changed. Reload drawing tickets before trying again')
    return rowTicket(data)
  },
  async comment(token, ticket, text, author, role) {
    storageReady()
    const { data, error } = await configuredClient(token).from('comments')
      .insert({ ticket_id: ticket.id, body: text, author_id: author })
      .select('comment_id,body,author_id,created_at,author:users!comments_author_id_fkey(display_name)').single()
    databaseError(error)
    return rowComment(data as unknown as RawComment, role)
  },
  async listMembers(token, revision) {
    storageReady(); const client = configuredClient(token)
    const found = await client.from('drawing_revisions').select('drawing:drawings!drawing_revisions_drawing_id_fkey(project_id)').eq('revision_id', revision).single()
    databaseError(found.error)
    const project = (found.data as unknown as { drawing?: { project_id?: string } })?.drawing?.project_id
    if (!project || !uuidPattern.test(project)) throw new ApiError(404, 'Drawing is not available')
    const result = await client.from('project_memberships').select('user:users!project_memberships_user_id_fkey(user_id,display_name,role:roles!users_role_id_fkey(name))').eq('project_id', project)
    databaseError(result.error)
    return (result.data || []).map(row => {
      const user = (row as unknown as { user: { user_id: string; display_name: string; role?: { name?: string } } }).user
      return { id: user.user_id, label: user.display_name || 'Project member', role: user.role?.name || 'Member' }
    })
  },
  async removeMember(token, revision, user) {
    storageReady(); const client = configuredClient(token)
    const found = await client.from('drawing_revisions').select('drawing:drawings!drawing_revisions_drawing_id_fkey(project_id)').eq('revision_id', revision).single()
    databaseError(found.error)
    const project = (found.data as unknown as { drawing?: { project_id?: string } })?.drawing?.project_id
    if (!project || !uuidPattern.test(project)) throw new ApiError(404, 'Drawing is not available')
    const result = await client.from('project_memberships').delete().eq('project_id', project).eq('user_id', user).select('user_id').maybeSingle()
    databaseError(result.error)
    if (!result.data) throw new ApiError(404, 'Plan member is no longer available')
  },
}
