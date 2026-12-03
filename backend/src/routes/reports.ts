import type { Router } from 'express'
import { isOverdue, type TicketStatus } from '../../../shared/ticketPolicy.mjs'
import { ApiError } from '../contracts.js'
import { asyncRoute, body, only, uuid, type Http } from '../http.js'
import { newId, objectName } from '../files.js'
import { buildReport, type ReportTicket } from '../report.js'

const statuses: TicketStatus[] = ['open', 'in_progress', 'ready_for_review', 'closed']
const labels: Record<TicketStatus, string> = { open: 'Open', in_progress: 'In Progress', ready_for_review: 'Review', closed: 'Complete' }
const roleLabels = { admin: 'Admin', project_manager: 'Project Manager', contractor: 'Contractor' }
export const maxReportTickets = 300

// S10 Export report: filtered punch list PDF, stored in the "reports" bucket and
// returned as a download. Never changes ticket data (BR-12).
export function reportRoutes(router: Router, http: Http) {
  const { gateway } = http

  router.post('/projects/:id/reports', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req, ['admin', 'project_manager'])
    const projectId = uuid(req.params.id, 'project ID')
    const project = http.member(actor, projectId)
    const input = body(req)
    only(input, ['statuses', 'contractorId', 'sheetId'])
    const chosen = input.statuses === undefined ? statuses : input.statuses
    if (!Array.isArray(chosen) || chosen.some(value => !statuses.includes(value as TicketStatus))) throw new ApiError(400, 'Choose statuses from Open, In Progress, Review and Complete')
    const contractor = input.contractorId === undefined || input.contractorId === null || input.contractorId === '' ? null : input.contractorId === 'unassigned' ? 'unassigned' : uuid(input.contractorId, 'contractor')
    const sheetId = input.sheetId === undefined || input.sheetId === null || input.sheetId === '' ? null : uuid(input.sheetId, 'sheet')

    const [all, people, sheets] = await Promise.all([gateway.listProjectTickets(token, projectId), gateway.projectPeople(token, projectId), gateway.listSheets(token, projectId)])
    const tickets = all.filter(ticket => (chosen as string[]).includes(ticket.status)
      && (!contractor || (contractor === 'unassigned' ? !ticket.assignee_id : ticket.assignee_id === contractor))
      && (!sheetId || ticket.drawing_id === sheetId))
      .sort((a, b) => (a.sheet_number || a.sheet_title).localeCompare(b.sheet_number || b.sheet_title) || a.page_no - b.page_no || String(a.created_at).localeCompare(String(b.created_at)))
    if (tickets.length > maxReportTickets) throw new ApiError(413, `The report would include ${tickets.length} tickets; narrow the filters to ${maxReportTickets} or fewer.`)

    const detailed: ReportTicket[] = []
    for (const ticket of tickets) {
      const media = await gateway.listMedia(token, ticket.id).catch(() => [])
      const photos: Buffer[] = []
      for (const item of media.filter(entry => entry.mediaType === 'photo' && entry.thumbnailKey).slice(0, 3)) {
        try { photos.push(await gateway.downloadObject(token, 'media', item.thumbnailKey!)) } catch { /* the report still lists the photo count */ }
      }
      detailed.push({ ...ticket, overdue: isOverdue(ticket, project.timezone), photos, photoCount: media.filter(entry => entry.mediaType === 'photo').length, videoCount: media.filter(entry => entry.mediaType === 'video').length })
    }
    const sheet = sheetId ? sheets.find(item => item.id === sheetId) : null
    const contractorLabel = contractor === 'unassigned' ? 'Unassigned' : contractor ? people.find(person => person.id === contractor)?.displayName || 'Selected contractor' : 'All'
    let pdf: Buffer
    try {
      pdf = await buildReport({ projectName: project.name, timezone: project.timezone, generatedBy: actor.displayName || actor.email, generatedRole: roleLabels[actor.role],
        generatedAt: new Date(), tickets: detailed,
        filters: { statuses: (chosen as TicketStatus[]).length === statuses.length ? 'All' : (chosen as TicketStatus[]).map(value => labels[value]).join(', ') || 'None', contractor: contractorLabel, sheet: sheet ? [sheet.sheetNumber, sheet.title].filter(Boolean).join(' ') : 'All' } })
    } catch { throw new ApiError(503, 'The report could not be generated. Try again.') }

    const now = new Date()
    const fileStamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
    const path = objectName(projectId, `${fileStamp}_${newId()}.pdf`)
    // The download still works if archiving the copy fails; the header reports it.
    const stored = await gateway.uploadObject(token, 'reports', path, pdf, 'application/pdf').then(() => true, () => false)
    const fileName = `${project.name.replace(/[^\w .-]/g, '_')} punch list ${fileStamp}.pdf`
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
    res.setHeader('X-Ticket-Count', String(tickets.length))
    res.setHeader('X-Report-Stored', String(stored))
    res.setHeader('Access-Control-Expose-Headers', 'X-Ticket-Count, X-Report-Stored, Content-Disposition')
    res.send(pdf)
  }))
}
