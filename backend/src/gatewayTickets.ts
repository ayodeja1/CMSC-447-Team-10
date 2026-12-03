import { ApiError, type Gateway, type MediaItem, type TicketActivity } from './contracts.js'
import { configuredClient, databaseError, roleFromName } from './supabase.js'
import { rowTicket, statusFromStorage, ticketSelection } from './ticketRows.js'

type TicketMethods = Pick<Gateway, 'projectPeople' | 'listProjectTickets' | 'listAssigned' | 'listActivity' | 'listMedia' | 'findMedia' | 'createMedia'>

// Same columns as ticketSelection, but the project join is !inner so it can filter.
const projectTicketSelection = ticketSelection.replace(
  'revision:drawing_revisions!tickets_revision_id_fkey(drawing:drawings!drawing_revisions_drawing_id_fkey(',
  'revision:drawing_revisions!tickets_revision_id_fkey!inner(drawing:drawings!drawing_revisions_drawing_id_fkey!inner(')
const mediaSelection = 'media_id,ticket_id,uploaded_by,storage_key,thumbnail_key,media_type,mime_type,file_name,size_bytes,created_at,uploader:users!media_uploaded_by_fkey(display_name)'
type RawMedia = { media_id: string; ticket_id: string; uploaded_by: string; storage_key: string; thumbnail_key: string | null; media_type: string; mime_type: string; file_name: string; size_bytes: number; created_at: string; uploader?: { display_name?: string } | null }
const rowMedia = (row: RawMedia): MediaItem => ({ id: row.media_id, ticketId: row.ticket_id, uploadedBy: row.uploaded_by, uploaderLabel: row.uploader?.display_name || 'Project participant',
  mediaType: row.media_type === 'Video' ? 'video' : 'photo', mimeType: row.mime_type, fileName: row.file_name, sizeBytes: Number(row.size_bytes), createdAt: row.created_at, storageKey: row.storage_key, thumbnailKey: row.thumbnail_key })

export const ticketGateway: TicketMethods = {
  async projectPeople(token, projectId) {
    const { data, error } = await configuredClient(token).from('project_memberships')
      .select('user:users!project_memberships_user_id_fkey(user_id,display_name,is_active,role:roles!users_role_id_fkey(name))').eq('project_id', projectId)
    databaseError(error, 'member')
    const people = []
    for (const row of (data || []) as unknown as { user: { user_id: string; display_name: string; is_active: boolean; role: { name: string } | null } | null }[]) {
      const role = roleFromName(row.user?.role?.name)
      if (row.user && row.user.is_active && role) people.push({ id: row.user.user_id, displayName: row.user.display_name || 'Project member', role })
    }
    return people.sort((a, b) => a.displayName.localeCompare(b.displayName))
  },
  async listProjectTickets(token, projectId) {
    const { data, error } = await configuredClient(token).from('tickets').select(projectTicketSelection)
      .eq('revision.drawing.project_id', projectId).order('created_at').order('ticket_id').limit(2001)
    databaseError(error)
    if ((data?.length || 0) > 2000) throw new ApiError(413, 'This project has more tickets than can be listed at once')
    return (data || []).map(rowTicket)
  },
  async listAssigned(token, userId) {
    const { data, error } = await configuredClient(token).from('tickets').select(ticketSelection).eq('assignee_id', userId)
      .order('due_date', { ascending: true, nullsFirst: false }).order('created_at').limit(1001)
    databaseError(error)
    if ((data?.length || 0) > 1000) throw new ApiError(413, 'Too many assigned tickets to list at once')
    return (data || []).map(rowTicket)
  },
  async listActivity(token, ticketId) {
    const { data, error } = await configuredClient(token).from('ticket_activity')
      .select('activity_id,actor_id,old_status,new_status,occurred_at,actor:users!ticket_activity_actor_id_fkey(display_name)').eq('ticket_id', ticketId).order('occurred_at')
    databaseError(error, 'activity')
    return ((data || []) as unknown as { activity_id: string; actor_id: string; old_status: string | null; new_status: string; occurred_at: string; actor?: { display_name?: string } | null }[])
      .map(row => ({ id: row.activity_id, actor_id: row.actor_id, actor_label: row.actor?.display_name || 'Project participant',
        old_status: row.old_status ? statusFromStorage(row.old_status) || null : null, new_status: statusFromStorage(row.new_status)!, occurred_at: row.occurred_at }) satisfies TicketActivity)
      .filter(row => row.new_status)
  },
  async listMedia(token, ticketId) {
    const { data, error } = await configuredClient(token).from('media').select(mediaSelection).eq('ticket_id', ticketId).order('created_at').limit(500)
    databaseError(error, 'media')
    return ((data || []) as unknown as RawMedia[]).map(rowMedia)
  },
  async findMedia(token, id) {
    const { data, error } = await configuredClient(token).from('media').select(mediaSelection).eq('media_id', id).maybeSingle()
    databaseError(error, 'media')
    return data ? rowMedia(data as unknown as RawMedia) : null
  },
  async createMedia(token, input) {
    const { data, error } = await configuredClient(token).from('media').insert({
      media_id: input.id, ticket_id: input.ticketId, uploaded_by: input.uploadedBy, storage_key: input.storageKey, thumbnail_key: input.thumbnailKey,
      media_type: input.mediaType === 'video' ? 'Video' : 'Photo', mime_type: input.mimeType, file_name: input.fileName, size_bytes: input.sizeBytes,
    }).select(mediaSelection).single()
    databaseError(error, 'media')
    return rowMedia(data as unknown as RawMedia)
  },
}
