import { randomBytes } from 'node:crypto'
import { ApiError } from './contracts.js'

export const cookieName = 'sitesync_session'
export class Sessions {
  private records = new Map<string, { token: string; expiresAt: number }>()
  constructor(private now = Date.now) {}
  create(token: string, expiresAt: number) {
    for (const [id, session] of this.records) if (session.expiresAt <= this.now()) this.records.delete(id)
    if (this.records.size >= 1000) throw new ApiError(503, 'Session capacity reached. Try again later')
    const expiry = Math.min(expiresAt, this.now() + 60 * 60 * 1000)
    if (!Number.isFinite(expiry) || expiry <= this.now()) throw new ApiError(401, 'Session expired')
    const id = randomBytes(32).toString('base64url')
    this.records.set(id, { token, expiresAt: expiry })
    return { id, maxAge: Math.floor((expiry - this.now()) / 1000) }
  }
  get(id?: string) {
    if (!id) return null
    const record = this.records.get(id)
    if (!record) return null
    if (record.expiresAt <= this.now()) { this.records.delete(id); return null }
    return record.token
  }
  remove(id?: string) { if (id) this.records.delete(id) }
}
export function sessionId(cookie: string | undefined) {
  const matches = (cookie || '').split(';').map(value => value.trim()).filter(value => value.startsWith(cookieName + '='))
  if (matches.length !== 1) return undefined
  const id = matches[0].slice(cookieName.length + 1)
  return /^[A-Za-z0-9_-]{43}$/.test(id) ? id : undefined
}
export function sessionCookie(id: string, maxAge: number, secure: boolean) {
  return cookieName + '=' + id + '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + (secure ? '; Secure' : '')
}
