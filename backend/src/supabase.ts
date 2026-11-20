import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { ApiError, type Role } from './contracts.js'

export function roleFromName(name: unknown): Role | null {
  if (name === 'Contractor') return 'contractor'
  if (name === 'Project Manager') return 'project_manager'
  if (name === 'Admin') return 'admin'
  return null
}
export const roleNames: Record<Role, string> = { contractor: 'Contractor', project_manager: 'Project Manager', admin: 'Admin' }

export function settings() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key || key.startsWith('sb_secret_')) throw new ApiError(503, 'Account service is not configured')
  try {
    const payload = JSON.parse(Buffer.from(key.split('.')[1] || '', 'base64url').toString())
    if (payload.role === 'service_role') throw new ApiError(503, 'Account service requires a publishable key')
  } catch (error) { if (error instanceof ApiError) throw error }
  return { url: url.replace(/\/$/, ''), key }
}

// Publishable key + the caller's JWT: every query runs under Row Level Security.
export function configuredClient(token?: string): SupabaseClient {
  const { url, key } = settings()
  return createClient(url, key, {
    global: token ? { headers: { Authorization: 'Bearer ' + token } } : undefined,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

export function databaseError(error: { code?: string } | null, what = 'ticket'): void {
  if (!error) return
  if (error.code === '42501') throw new ApiError(403, 'You do not have permission to make this change.')
  if (['23514', '23502', '22001', '22P02', '22007', '22008'].includes(error.code || '')) throw new ApiError(400, 'Invalid ' + what + ' information')
  if (error.code === '23505') throw new ApiError(409, 'That ' + what + ' already exists')
  if (error.code === '23503') throw new ApiError(409, 'A related record is no longer available')
  if (error.code === 'P0001') throw new ApiError(409, 'That change is not allowed in the current state')
  throw new ApiError(503, 'SiteSync storage is unavailable')
}

export function storageReady() {
  if (process.env.TICKET_AUTHORIZATION_READY !== 'true') throw new ApiError(503, 'Saved tickets are awaiting database permission setup')
}

export function authError(error: { status?: number } | null, fallback: ApiError) {
  if (!error) return
  if (!error.status || error.status >= 500) throw new ApiError(503, 'Account service is unavailable')
  throw fallback
}

export async function userFor(client: SupabaseClient, token: string) {
  const { data, error } = await client.auth.getUser(token)
  authError(error, new ApiError(401, 'Your session expired. Sign in again'))
  if (!data.user) throw new ApiError(401, 'Your session expired. Sign in again')
  return data.user
}

