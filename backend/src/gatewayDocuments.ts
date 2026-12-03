import { ApiError, type DocumentItem, type Gateway, type NotificationItem } from './contracts.js'
import { configuredClient, databaseError } from './supabase.js'

type Methods = Pick<Gateway, 'downloadObject' | 'listDocuments' | 'findDocument' | 'createDocument' | 'deleteDocument' | 'listNotifications' | 'unreadCount' | 'markRead'>
const documentSelection = 'document_id,project_id,file_name,storage_key,mime_type,size_bytes,uploaded_by,created_at,uploader:users!documents_uploaded_by_fkey(display_name)'
type RawDocument = { document_id: string; project_id: string; file_name: string; storage_key: string; mime_type: string; size_bytes: number; uploaded_by: string; created_at: string; uploader?: { display_name?: string } | null }
const rowDocument = (row: RawDocument): DocumentItem => ({ id: row.document_id, projectId: row.project_id, fileName: row.file_name, storageKey: row.storage_key, mimeType: row.mime_type,
  sizeBytes: Number(row.size_bytes), uploadedBy: row.uploaded_by, uploaderLabel: row.uploader?.display_name || 'Project participant', createdAt: row.created_at })

export const documentGateway: Methods = {
  async downloadObject(token, bucket, path) {
    const { data, error } = await configuredClient(token).storage.from(bucket).download(path)
    if (error || !data) throw new ApiError(error && /not found/i.test(error.message) ? 404 : 503, 'The file could not be read from storage')
    return Buffer.from(await data.arrayBuffer())
  },
  async listDocuments(token, projectId) {
    const { data, error } = await configuredClient(token).from('documents').select(documentSelection).eq('project_id', projectId).order('created_at', { ascending: false }).limit(1000)
    databaseError(error, 'document')
    return ((data || []) as unknown as RawDocument[]).map(rowDocument)
  },
  async findDocument(token, id) {
    const { data, error } = await configuredClient(token).from('documents').select(documentSelection).eq('document_id', id).maybeSingle()
    databaseError(error, 'document')
    return data ? rowDocument(data as unknown as RawDocument) : null
  },
  async createDocument(token, input) {
    const { data, error } = await configuredClient(token).from('documents').insert({ document_id: input.id, project_id: input.projectId, file_name: input.fileName,
      storage_key: input.storageKey, mime_type: input.mimeType, size_bytes: input.sizeBytes, uploaded_by: input.uploadedBy }).select(documentSelection).single()
    databaseError(error, 'document')
    return rowDocument(data as unknown as RawDocument)
  },
  async deleteDocument(token, id) {
    const { data, error } = await configuredClient(token).from('documents').delete().eq('document_id', id).select('document_id').maybeSingle()
    databaseError(error, 'document')
    if (!data) throw new ApiError(404, 'Document is not available')
  },
  async listNotifications(token, userId, limit) {
    const { data, error } = await configuredClient(token).from('notifications').select('notification_id,kind,project_id,ticket_id,message,read_at,created_at')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(limit)
    databaseError(error, 'notification')
    return (data || []).map(row => ({ id: row.notification_id, kind: row.kind, projectId: row.project_id, ticketId: row.ticket_id, message: row.message, readAt: row.read_at, createdAt: row.created_at }) as NotificationItem)
  },
  async unreadCount(token, userId) {
    const { count, error } = await configuredClient(token).from('notifications').select('notification_id', { count: 'exact', head: true }).eq('user_id', userId).is('read_at', null)
    databaseError(error, 'notification')
    return count || 0
  },
  async markRead(token, userId, ids) {
    let query = configuredClient(token).from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null)
    if (ids) query = query.in('notification_id', ids)
    const { data, error } = await query.select('notification_id')
    databaseError(error, 'notification')
    return data?.length || 0
  },
}
