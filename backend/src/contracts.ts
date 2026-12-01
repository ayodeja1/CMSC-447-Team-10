import type { TicketRole, TicketStatus } from '../../shared/ticketPolicy.mjs'

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Role = 'admin' | 'project_manager' | 'contractor'
export type AccountStatus = 'pending' | 'denied' | 'active' | 'inactive' | 'unprovisioned'
export interface ProjectAccess { name: string; timezone: string; archived: boolean }
// A signed-in, approved user. Role is global; project content also needs membership.
export interface Actor { id: string; email: string; displayName: string; role: Role; projects: Record<string, ProjectAccess> }
export interface Me { id: string; email: string; displayName: string; role: Role | null; status: AccountStatus }
export interface ProjectSummary { id: string; name: string; timezone: string; archived: boolean }

export type AdminRole = Role | 'pending' | 'denied'
export interface AdminUser { id: string; email: string; displayName: string; role: AdminRole | null; isActive: boolean; createdAt: string }
export interface AdminProject extends ProjectSummary { managerId: string | null; memberIds: string[]; createdAt: string }
export interface AuditEntry { id: string; actorId: string; action: string; targetType: 'user' | 'project'; targetId: string; detail: string | null; occurredAt: string }
export interface NewProject { name: string; timezone: string; managerId: string | null }
export interface Revision { id: string; drawingId: string; projectId: string; revisionNo: number; pageCount: number; mimeType: string; storageKey: string; sizeBytes: number; createdAt?: string }
export const disciplines = ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing', 'Civil', 'Landscape', 'General'] as const
export type Discipline = typeof disciplines[number]
export interface RevisionSummary { id: string; revisionNo: number; pageCount: number; mimeType: string; sizeBytes: number; createdAt: string; uploadedBy: string | null }
export interface Sheet { id: string; projectId: string; title: string; sheetNumber: string; discipline: Discipline; createdAt: string; revisions: RevisionSummary[] }
export interface NewSheet { projectId: string; title: string; sheetNumber: string; discipline: Discipline }
export interface NewRevision { drawingId: string; storageKey: string; mimeType: string; pageCount: number; sizeBytes: number; uploadedBy: string }
export type Bucket = 'drawings' | 'media' | 'documents' | 'reports'
export interface Markup { id: string; revisionId: string; page: number; authorId: string; layer: string; points: [number, number][]; createdAt: string }
export interface NewMarkup { revisionId: string; page: number; authorId: string; layer: string; points: [number, number][] }
export interface ProjectPerson { id: string; displayName: string; role: Role }
export interface MediaItem { id: string; ticketId: string; uploadedBy: string; uploaderLabel: string; mediaType: 'photo' | 'video'; mimeType: string; fileName: string; sizeBytes: number; createdAt: string; storageKey: string; thumbnailKey: string | null }
export interface NewMedia { id: string; ticketId: string; uploadedBy: string; storageKey: string; thumbnailKey: string | null; mediaType: 'photo' | 'video'; mimeType: string; fileName: string; sizeBytes: number }
export interface DocumentItem { id: string; projectId: string; fileName: string; storageKey: string; mimeType: string; sizeBytes: number; uploadedBy: string; uploaderLabel: string; createdAt: string }
export interface NewDocument { id: string; projectId: string; fileName: string; storageKey: string; mimeType: string; sizeBytes: number; uploadedBy: string }
export interface NotificationItem { id: string; kind: 'ticket_assigned' | 'status_changed' | 'comment_added' | 'account_approved'; projectId: string | null; ticketId: string | null; message: string; readAt: string | null; createdAt: string }
export interface TicketComment { id: string; text: string; author_id: string; author_role?: TicketRole | null; created_at?: string; author_label?: string }
export interface TicketActivity { id: string; actor_id: string; actor_label: string; old_status: TicketStatus | null; new_status: TicketStatus; occurred_at: string }
export interface Ticket {
  id: string; revision_id: string; project_id: string; drawing_id: string; sheet_title: string; sheet_number: string
  page_no: number; x_norm: number; y_norm: number; title: string; description: string; status: TicketStatus
  creator_id: string; assignee_id: string | null; assignee_label: string | null; due_date: string | null
  created_at?: string; updated_at?: string; comments: TicketComment[]
}
export type NewTicket = Pick<Ticket, 'revision_id' | 'page_no' | 'x_norm' | 'y_norm' | 'title' | 'description' | 'assignee_id' | 'due_date'>
export type TicketPatch = Partial<Pick<Ticket, 'title' | 'description' | 'status' | 'assignee_id' | 'due_date'>>

export interface Gateway {
  signIn(email: string, password: string): Promise<{ token: string; expiresAt: number }>
  // Creates an Auth identity; a database trigger adds the Pending profile.
  signUp(email: string, password: string, displayName: string, redirectTo: string): Promise<{ confirmationRequired: boolean; session?: { token: string; expiresAt: number } }>
  requestPasswordReset(email: string, redirectTo: string): Promise<void>
  // Sets a new password for the user that owns `token` (reset link or session).
  setPassword(token: string, password: string): Promise<void>
  me(token: string): Promise<Me>
  updateDisplayName(token: string, userId: string, displayName: string): Promise<void>
  // Approved users only; throws 403 for Pending/Denied/inactive accounts.
  authenticate(token: string): Promise<Actor>
  listProjects(token: string): Promise<ProjectSummary[]>
  adminListUsers(token: string): Promise<AdminUser[]>
  adminSetRole(token: string, userId: string, role: AdminRole): Promise<void>
  adminSetActive(token: string, userId: string, active: boolean): Promise<void>
  adminListProjects(token: string): Promise<AdminProject[]>
  adminCreateProject(token: string, input: NewProject): Promise<ProjectSummary>
  adminSetArchived(token: string, projectId: string, archived: boolean): Promise<void>
  adminAddMember(token: string, projectId: string, userId: string): Promise<void>
  adminRemoveMember(token: string, projectId: string, userId: string): Promise<void>
  adminAudit(token: string, limit: number): Promise<AuditEntry[]>
  revision(token: string, id: string): Promise<Revision | null>
  listSheets(token: string, projectId: string): Promise<Sheet[]>
  sheet(token: string, sheetId: string): Promise<Sheet | null>
  createSheet(token: string, input: NewSheet): Promise<Sheet>
  createRevision(token: string, input: NewRevision): Promise<RevisionSummary>
  listMarkups(token: string, revisionId: string): Promise<Markup[]>
  findMarkup(token: string, id: string): Promise<Markup | null>
  createMarkup(token: string, input: NewMarkup): Promise<Markup>
  deleteMarkup(token: string, id: string): Promise<void>
  uploadObject(token: string, bucket: Bucket, path: string, bytes: Buffer, contentType: string): Promise<void>
  removeObject(token: string, bucket: Bucket, path: string): Promise<void>
  signedUrl(token: string, bucket: Bucket, path: string, seconds: number, downloadName?: string): Promise<string>
  downloadObject(token: string, bucket: Bucket, path: string): Promise<Buffer>
  listDocuments(token: string, projectId: string): Promise<DocumentItem[]>
  findDocument(token: string, id: string): Promise<DocumentItem | null>
  createDocument(token: string, input: NewDocument): Promise<DocumentItem>
  deleteDocument(token: string, id: string): Promise<void>
  listNotifications(token: string, userId: string, limit: number): Promise<NotificationItem[]>
  unreadCount(token: string, userId: string): Promise<number>
  markRead(token: string, userId: string, ids: string[] | null): Promise<number>
  list(token: string, revision: string, assignee?: string): Promise<Ticket[]>
  find(token: string, id: string): Promise<Ticket | null>
  create(token: string, input: NewTicket, author: string): Promise<Ticket>
  update(token: string, ticket: Ticket, patch: TicketPatch): Promise<Ticket>
  comment(token: string, ticket: Ticket, text: string, author: string, role: TicketRole): Promise<TicketComment>
  projectPeople(token: string, projectId: string): Promise<ProjectPerson[]>
  listProjectTickets(token: string, projectId: string): Promise<Ticket[]>
  listAssigned(token: string, userId: string): Promise<Ticket[]>
  listActivity(token: string, ticketId: string): Promise<TicketActivity[]>
  listMedia(token: string, ticketId: string): Promise<MediaItem[]>
  findMedia(token: string, id: string): Promise<MediaItem | null>
  createMedia(token: string, input: NewMedia): Promise<MediaItem>
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const controlPattern = /[\u0000-\u001f\u007f]/
export const limits = { displayName: 80, email: 254, passwordMin: 8, passwordMax: 72, title: 120, description: 4000, comment: 2000, projectName: 120 } as const

export function displayNameValid(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= limits.displayName && !controlPattern.test(value)
}
export function emailValid(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length <= limits.email && emailPattern.test(value.trim())
}
export function passwordValid(value: unknown): value is string {
  return typeof value === 'string' && value.length >= limits.passwordMin && value.length <= limits.passwordMax
}
export function signUpProblem(displayName: unknown, email: unknown, password: unknown): string | null {
  if (!displayNameValid(displayName)) return 'Enter a name of 80 characters or fewer.'
  if (!emailValid(email)) return 'Enter a valid email address.'
  if (!passwordValid(password)) return 'Password does not meet the minimum length.'
  return null
}
export function detailsValid(title: unknown, description: unknown): boolean {
  return typeof title === 'string' && title.trim().length > 0 && title.trim().length <= limits.title &&
    typeof description === 'string' && description.trim().length <= limits.description // DV-08: optional
}
export function timezoneValid(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 64) return false
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return true } catch { return false }
}
export function dateValid(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}
