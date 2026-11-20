import { ApiError, type Gateway, type Markup } from './contracts.js'
import { configuredClient, databaseError } from './supabase.js'

type MarkupMethods = Pick<Gateway, 'listMarkups' | 'findMarkup' | 'createMarkup' | 'deleteMarkup'>
const selection = 'markup_id,revision_id,page_no,author_id,layer_name,geometry,created_at'
type RawMarkup = { markup_id: string; revision_id: string; page_no: number; author_id: string; layer_name: string; geometry: { points?: unknown }; created_at: string }

function rowMarkup(row: RawMarkup): Markup {
  const points = Array.isArray(row.geometry?.points) ? (row.geometry.points as unknown[]).filter((point): point is [number, number] =>
    Array.isArray(point) && point.length === 2 && point.every(value => typeof value === 'number' && value >= 0 && value <= 1)) : []
  return { id: row.markup_id, revisionId: row.revision_id, page: row.page_no, authorId: row.author_id, layer: row.layer_name, points, createdAt: row.created_at }
}

export const markupGateway: MarkupMethods = {
  async listMarkups(token, revisionId) {
    const { data, error } = await configuredClient(token).from('markups').select(selection).eq('revision_id', revisionId).order('created_at').order('markup_id').limit(5001)
    databaseError(error, 'markup')
    if ((data?.length || 0) > 5000) throw new ApiError(413, 'This drawing has too many markups to load at once')
    return ((data || []) as RawMarkup[]).map(rowMarkup)
  },
  async findMarkup(token, id) {
    const { data, error } = await configuredClient(token).from('markups').select(selection).eq('markup_id', id).maybeSingle()
    databaseError(error, 'markup')
    return data ? rowMarkup(data as RawMarkup) : null
  },
  async createMarkup(token, input) {
    const { data, error } = await configuredClient(token).from('markups')
      .insert({ revision_id: input.revisionId, page_no: input.page, author_id: input.authorId, kind: 'Freehand', layer_name: input.layer, geometry: { points: input.points } })
      .select(selection).single()
    databaseError(error, 'markup')
    return rowMarkup(data as RawMarkup)
  },
  async deleteMarkup(token, id) {
    const { data, error } = await configuredClient(token).from('markups').delete().eq('markup_id', id).select('markup_id').maybeSingle()
    databaseError(error, 'markup')
    if (!data) throw new ApiError(404, 'Markup is not available')
  },
}
