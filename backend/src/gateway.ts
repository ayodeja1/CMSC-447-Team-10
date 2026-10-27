import { createClient, type User } from '@supabase/supabase-js'
import { ApiError, uuidPattern, type Actor, type Gateway, type Ticket, type TicketComment } from './contracts.js'
import type { TicketRole } from '../../shared/ticketPolicy.mjs'

export function actorFromUser(user: Pick<User, 'id' | 'app_metadata'>): Actor {
  // getUser returns a fresh server record. Never inspect user_metadata for roles.
  const source = user.app_metadata?.revision_roles
  const labelSource = user.app_metadata?.revision_labels
  const roles: Actor['roles'] = Object.create(null)
  const labels: Actor['labels'] = Object.create(null)
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    for (const [revision, role] of Object.entries(source)) {
      if (uuidPattern.test(revision) && (role === 'viewer' || role === 'member' || role === 'admin')) {
        roles[revision.toLowerCase()] = role as TicketRole
        const label = labelSource && Object.hasOwn(labelSource, revision) ? labelSource[revision] : null
        labels[revision.toLowerCase()] = typeof label === 'string' && label.trim() ? label.trim().slice(0, 150) : 'Saved drawing'
      }
    }
  }
  return { id: user.id, roles, labels }
}

function configuredClient(token?: string) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key || key.startsWith('sb_secret_')) throw new ApiError(503, 'Account service is not configured')
  // A service-role key must never bypass the caller's row-level permissions.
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
const selection = 'id,revision_id,page_no,x_norm,y_norm,title,description,status,creator_id,comments:ticket_comments(id,text,author_id,author_role,created_at)'
function rowTicket(data: unknown): Ticket {
  const row = data as Ticket
  return { ...row, comments: Array.isArray(row.comments) ? [...row.comments].sort((a, b) => (a.created_at || '').localeCompare(b.created_at || '') || a.id.localeCompare(b.id)) : [] }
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
    const { data, error } = await configuredClient(token).auth.getUser(token)
    if (error && (!error.status || error.status >= 500)) throw new ApiError(503, 'Account service is unavailable')
    if (error || !data.user) throw new ApiError(401, 'Your session expired. Sign in again')
    return actorFromUser(data.user)
  },
  async list(token, revision) {
    storageReady()
    const { data, error } = await configuredClient(token).from('tickets').select(selection)
      .eq('revision_id', revision).order('created_at').order('id').limit(501)
    databaseError(error)
    if ((data?.length || 0) > 500) throw new ApiError(413, 'This drawing needs paginated ticket loading')
    return (data || []).map(rowTicket)
  },
  async find(token, id) {
    storageReady()
    const { data, error } = await configuredClient(token).from('tickets').select(selection).eq('id', id).maybeSingle()
    databaseError(error)
    return data ? rowTicket(data) : null
  },
  async create(token, input, author) {
    storageReady()
    const { data, error } = await configuredClient(token).from('tickets')
      .insert({ ...input, creator_id: author, status: 'open' }).select(selection).single()
    databaseError(error)
    return rowTicket(data)
  },
  async update(token, ticket, patch) {
    storageReady()
    // Compare-and-swap prevents a member's stale update from reopening a ticket
    // that an admin closed after it was loaded.
    const { data, error } = await configuredClient(token).from('tickets').update(patch)
      .eq('id', ticket.id).eq('revision_id', ticket.revision_id).eq('status', ticket.status).select(selection).maybeSingle()
    databaseError(error)
    if (!data) throw new ApiError(409, 'Ticket changed. Refresh it before trying again')
    return rowTicket(data)
  },
  async comment(token, ticket, text, author, role) {
    storageReady()
    const { data, error } = await configuredClient(token).from('ticket_comments')
      .insert({ ticket_id: ticket.id, text, author_id: author, author_role: role })
      .select('id,text,author_id,author_role,created_at').single()
    databaseError(error)
    return data as TicketComment
  },
}
