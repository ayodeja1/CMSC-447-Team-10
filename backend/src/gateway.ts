import { storageTicketStatuses } from '../../shared/ticketPolicy.mjs'
import { ApiError, uuidPattern, type Actor, type Gateway, type Me, type Role, type Ticket, type TicketComment } from './contracts.js'
import { authError, configuredClient, databaseError, roleFromName, settings, storageReady, userFor } from './supabase.js'
import { adminGateway } from './gatewayAdmin.js'
import { ticketGateway } from './gatewayTickets.js'
import { rowComment, rowTicket, ticketSelection, type RawComment } from './ticketRows.js'
export { rowTicket, ticketSelection } from './ticketRows.js'
import { sheetGateway } from './gatewaySheets.js'
import { markupGateway } from './gatewayMarkups.js'
import { documentGateway } from './gatewayDocuments.js'
export { roleFromName, roleNames } from './supabase.js'

export const supabaseGateway: Gateway = {
  ...adminGateway,
  ...ticketGateway,
  ...sheetGateway,
  ...markupGateway,
  ...documentGateway,
  async signIn(email, password) {
    const { data, error } = await configuredClient().auth.signInWithPassword({ email, password })
    if (error?.status === 429) throw new ApiError(429, 'Too many sign-in attempts. Try again later')
    // SCRUM-65: Supabase refuses unconfirmed accounts with this code (correct password).
    if (error?.code === 'email_not_confirmed') throw new ApiError(403, 'Confirm your email address first. Open the link we emailed you, then sign in.')
    authError(error, new ApiError(401, 'Incorrect email or password.'))
    if (!data.session) throw new ApiError(401, 'Incorrect email or password.')
    return { token: data.session.access_token, expiresAt: (data.session.expires_at || 0) * 1000 }
  },
  async signUp(email, password, displayName, redirectTo) {
    // Confirmation links return to /signin on the app's own origin (then /pending).
    const { data, error } = await configuredClient().auth.signUp({ email, password,
      options: { data: { display_name: displayName }, emailRedirectTo: redirectTo } })
    if (error && (!error.status || error.status >= 500)) throw new ApiError(503, 'Account service is unavailable')
    if (error?.status === 429) throw new ApiError(429, 'Too many sign-up attempts. Try again later')
    if (error?.code === 'user_already_exists' || error?.code === 'email_exists') throw new ApiError(409, 'An account with this email already exists.')
    if (error?.code === 'weak_password') throw new ApiError(400, 'Password does not meet the minimum length.')
    if (error?.code === 'signup_disabled' || error?.code === 'email_provider_disabled') throw new ApiError(403, 'Account sign-up is disabled')
    if (error || !data.user) throw new ApiError(400, 'Account could not be created with those details')
    // SCRUM-66: with email confirmation on, Supabase answers a repeat sign-up with
    // a stand-in user that has no identities instead of an error.
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new ApiError(409, 'An account with this email already exists.')
    if (!data.session) return { confirmationRequired: true }
    return { confirmationRequired: false, session: { token: data.session.access_token, expiresAt: (data.session.expires_at || 0) * 1000 } }
  },
  async requestPasswordReset(email, redirectTo) {
    const { error } = await configuredClient().auth.resetPasswordForEmail(email, { redirectTo })
    if (error?.status === 429) throw new ApiError(429, 'Too many password reset attempts. Try again later')
    if (error && (!error.status || error.status >= 500)) throw new ApiError(503, 'Account service is unavailable')
    // Other errors (unknown address, etc.) are not revealed.
  },
  async setPassword(token, password) {
    const { url, key } = settings()
    let response: globalThis.Response
    try {
      response = await fetch(url + '/auth/v1/user', { method: 'PUT', headers: { apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) })
    } catch { throw new ApiError(503, 'Account service is unavailable') }
    if (response.ok) return
    const detail = await response.json().catch(() => ({})) as { error_code?: string; code?: string }
    const code = detail.error_code || detail.code
    if (response.status === 401 || response.status === 403) throw new ApiError(401, 'This link or session has expired. Request a new reset link or sign in again.')
    if (code === 'reauthentication_needed') throw new ApiError(401, 'Sign out and sign in again before changing your password.')
    if (code === 'same_password') throw new ApiError(400, 'Choose a password you have not used before.')
    if (code === 'weak_password' || response.status === 422) throw new ApiError(400, 'Password does not meet the minimum length.')
    if (response.status === 429) throw new ApiError(429, 'Too many password changes. Try again later')
    throw new ApiError(503, 'Account service is unavailable')
  },
  async me(token) {
    const client = configuredClient(token)
    const user = await userFor(client, token)
    const profile = await client.from('users').select('user_id,display_name,is_active,role:roles!users_role_id_fkey(name)').eq('user_id', user.id).maybeSingle()
    databaseError(profile.error, 'profile')
    const raw = profile.data as unknown as { user_id: string; display_name: string; is_active: boolean; role: { name: string } | null } | null
    const base = { id: user.id, email: user.email || '', displayName: raw?.display_name || '' }
    if (!raw || raw.user_id !== user.id) return { ...base, role: null, status: 'unprovisioned' } satisfies Me
    if (raw.is_active !== true) return { ...base, role: null, status: 'inactive' }
    if (raw.role?.name === 'Pending') return { ...base, role: null, status: 'pending' }
    if (raw.role?.name === 'Denied') return { ...base, role: null, status: 'denied' }
    const role = roleFromName(raw.role?.name)
    return { ...base, role, status: role ? 'active' : 'unprovisioned' }
  },
  async updateDisplayName(token, userId, displayName) {
    const { data, error } = await configuredClient(token).from('users').update({ display_name: displayName }).eq('user_id', userId).select('user_id').maybeSingle()
    databaseError(error, 'profile')
    if (!data) throw new ApiError(403, 'You do not have permission to make this change.')
  },
  async authenticate(token) {
    const me = await supabaseGateway.me(token)
    if (me.status === 'pending') throw new ApiError(403, 'Your account is waiting for an Admin to approve access')
    if (me.status === 'denied') throw new ApiError(403, 'Your access request was denied. Contact an Admin if this is a mistake')
    if (me.status !== 'active' || !me.role) throw new ApiError(403, 'Application access is not provisioned')
    storageReady()
    // Current membership rows, not JWT metadata. Admins have no membership bypass.
    const result = await configuredClient(token).from('project_memberships')
      .select('project:projects!project_memberships_project_id_fkey(project_id,name,timezone,archived_at)').eq('user_id', me.id)
    databaseError(result.error, 'membership')
    const actor: Actor = { id: me.id, email: me.email, displayName: me.displayName, role: me.role, projects: Object.create(null) }
    for (const row of (result.data || []) as unknown as { project: { project_id: string; name: string; timezone: string; archived_at: string | null } | null }[]) {
      if (!row.project) continue
      if (!uuidPattern.test(row.project.project_id)) throw new ApiError(502, 'Invalid project membership')
      actor.projects[row.project.project_id.toLowerCase()] = { name: row.project.name, timezone: row.project.timezone, archived: Boolean(row.project.archived_at) }
    }
    return actor
  },
  async listProjects(token) {
    storageReady()
    const { data, error } = await configuredClient(token).from('projects').select('project_id,name,timezone,archived_at').order('name')
    databaseError(error, 'project')
    return (data || []).map(row => ({ id: row.project_id, name: row.name, timezone: row.timezone, archived: Boolean(row.archived_at) }))
  },
  async revision(token, id) {
    const { data, error } = await configuredClient(token).from('drawing_revisions')
      .select('revision_id,drawing_id,revision_no,page_count,mime_type,storage_key,size_bytes,created_at,drawing:drawings!drawing_revisions_drawing_id_fkey(project_id)')
      .eq('revision_id', id).maybeSingle()
    databaseError(error, 'drawing')
    if (!data) return null
    const row = data as unknown as { revision_id: string; drawing_id: string; revision_no: number; page_count: number; mime_type: string; storage_key: string; size_bytes: number; created_at: string; drawing: { project_id: string } | null }
    if (!row.drawing || !Number.isInteger(row.page_count) || row.page_count < 1) throw new ApiError(502, 'Invalid drawing revision')
    return { id: row.revision_id, drawingId: row.drawing_id, projectId: row.drawing.project_id, revisionNo: row.revision_no, pageCount: row.page_count,
      mimeType: row.mime_type, storageKey: row.storage_key, sizeBytes: Number(row.size_bytes), createdAt: row.created_at }
  },
  async list(token, revision, assignee) {
    let query = configuredClient(token).from('tickets').select(ticketSelection).eq('revision_id', revision)
    if (assignee) query = query.eq('assignee_id', assignee)
    const { data, error } = await query.order('created_at').order('ticket_id').limit(501)
    databaseError(error)
    if ((data?.length || 0) > 500) throw new ApiError(413, 'This drawing needs paginated ticket loading')
    return (data || []).map(rowTicket)
  },
  async find(token, id) {
    const { data, error } = await configuredClient(token).from('tickets').select(ticketSelection).eq('ticket_id', id).maybeSingle()
    databaseError(error)
    return data ? rowTicket(data) : null
  },
  async create(token, input, author) {
    const { data, error } = await configuredClient(token).from('tickets')
      .insert({ ...input, creator_id: author, status: storageTicketStatuses.open }).select(ticketSelection).single()
    databaseError(error)
    return rowTicket(data)
  },
  async update(token, ticket, patch) {
    const stored = { ...patch, ...(patch.status ? { status: storageTicketStatuses[patch.status] } : {}) }
    const { data, error } = await configuredClient(token).from('tickets').update(stored)
      .eq('ticket_id', ticket.id).eq('revision_id', ticket.revision_id).eq('status', storageTicketStatuses[ticket.status]).select(ticketSelection).maybeSingle()
    databaseError(error)
    if (!data) throw new ApiError(409, 'Ticket changed. Reload the ticket before trying again')
    return rowTicket(data)
  },
  async comment(token, ticket, text, author, role) {
    const { data, error } = await configuredClient(token).from('comments')
      .insert({ ticket_id: ticket.id, body: text, author_id: author })
      .select('comment_id,body,author_id,created_at,author:users!comments_author_id_fkey(display_name)').single()
    databaseError(error, 'comment')
    return rowComment(data as unknown as RawComment, role as Role)
  },
}
