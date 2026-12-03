import { ApiError, disciplines, type Discipline, type Gateway, type RevisionSummary, type Sheet } from './contracts.js'
import { configuredClient, databaseError } from './supabase.js'

type SheetMethods = Pick<Gateway, 'listSheets' | 'sheet' | 'createSheet' | 'createRevision' | 'uploadObject' | 'removeObject' | 'signedUrl'>

const sheetSelection = 'drawing_id,project_id,title,sheet_number,discipline,created_at,' +
  'revisions:drawing_revisions!drawing_revisions_drawing_id_fkey(revision_id,revision_no,page_count,mime_type,size_bytes,created_at,uploaded_by)'
type RawRevision = { revision_id: string; revision_no: number; page_count: number; mime_type: string; size_bytes: number; created_at: string; uploaded_by: string | null }
type RawSheet = { drawing_id: string; project_id: string; title: string; sheet_number: string; discipline: string; created_at: string; revisions?: RawRevision[] }

export function rowRevision(row: RawRevision): RevisionSummary {
  return { id: row.revision_id, revisionNo: row.revision_no, pageCount: row.page_count, mimeType: row.mime_type, sizeBytes: Number(row.size_bytes), createdAt: row.created_at, uploadedBy: row.uploaded_by }
}
function rowSheet(row: RawSheet): Sheet {
  const discipline = (disciplines as readonly string[]).includes(row.discipline) ? row.discipline as Discipline : 'General'
  return { id: row.drawing_id, projectId: row.project_id, title: row.title, sheetNumber: row.sheet_number || '', discipline, createdAt: row.created_at,
    revisions: (row.revisions || []).map(rowRevision).sort((a, b) => b.revisionNo - a.revisionNo) }
}

function storageError(error: { message?: string; statusCode?: string | number; status?: number } | null, action: string) {
  if (!error) return
  const status = Number(error.statusCode || error.status || 0)
  if (status === 403 || /row-level security|unauthorized/i.test(error.message || '')) throw new ApiError(403, 'You do not have permission to ' + action + ' this file.')
  if (status === 404 || /not found/i.test(error.message || '')) throw new ApiError(404, 'The file is no longer available.')
  if (status === 409 || /already exists|duplicate/i.test(error.message || '')) throw new ApiError(409, 'A file with that name already exists.')
  if (status === 413 || /too large|maximum allowed size/i.test(error.message || '')) throw new ApiError(400, 'The file is larger than this bucket allows.')
  throw new ApiError(503, 'File storage is unavailable')
}

export const sheetGateway: SheetMethods = {
  async listSheets(token, projectId) {
    const { data, error } = await configuredClient(token).from('drawings').select(sheetSelection).eq('project_id', projectId).order('sheet_number').order('title')
    databaseError(error, 'sheet')
    return ((data || []) as unknown as RawSheet[]).map(rowSheet)
  },
  async sheet(token, sheetId) {
    const { data, error } = await configuredClient(token).from('drawings').select(sheetSelection).eq('drawing_id', sheetId).maybeSingle()
    databaseError(error, 'sheet')
    return data ? rowSheet(data as unknown as RawSheet) : null
  },
  async createSheet(token, input) {
    const { data, error } = await configuredClient(token).from('drawings')
      .insert({ project_id: input.projectId, title: input.title, sheet_number: input.sheetNumber, discipline: input.discipline }).select(sheetSelection).single()
    if (error?.code === '23505') throw new ApiError(409, 'Another sheet in this project already uses that sheet number.')
    databaseError(error, 'sheet')
    return rowSheet(data as unknown as RawSheet)
  },
  async createRevision(token, input) {
    const { data, error } = await configuredClient(token).from('drawing_revisions')
      .insert({ drawing_id: input.drawingId, storage_key: input.storageKey, mime_type: input.mimeType, page_count: input.pageCount, size_bytes: input.sizeBytes, uploaded_by: input.uploadedBy })
      .select('revision_id,revision_no,page_count,mime_type,size_bytes,created_at,uploaded_by').single()
    databaseError(error, 'revision')
    return rowRevision(data as unknown as RawRevision)
  },
  async uploadObject(token, bucket, path, bytes, contentType) {
    const { error } = await configuredClient(token).storage.from(bucket).upload(path, bytes, { contentType, upsert: false, cacheControl: '3600' })
    storageError(error as never, 'upload')
  },
  async removeObject(token, bucket, path) {
    const { error } = await configuredClient(token).storage.from(bucket).remove([path])
    storageError(error as never, 'remove')
  },
  async signedUrl(token, bucket, path, seconds, downloadName) {
    const { data, error } = await configuredClient(token).storage.from(bucket).createSignedUrl(path, seconds, downloadName ? { download: downloadName } : undefined)
    storageError(error as never, 'open')
    if (!data?.signedUrl) throw new ApiError(503, 'File storage is unavailable')
    return data.signedUrl
  },
}
