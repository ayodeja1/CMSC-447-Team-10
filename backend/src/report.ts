import PDFDocument from 'pdfkit'
import type { Ticket } from './contracts.js'

const statusLabels: Record<string, string> = { open: 'Open', in_progress: 'In Progress', ready_for_review: 'Review', closed: 'Complete' }

export interface ReportTicket extends Ticket { overdue: boolean; photos: Buffer[]; videoCount: number; photoCount: number }
export interface ReportInput {
  projectName: string; timezone: string; generatedBy: string; generatedRole: string; generatedAt: Date
  filters: { statuses: string; contractor: string; sheet: string }; tickets: ReportTicket[]
}

function stamp(date: Date, timezone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(date).map(part => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute} ${timezone}`
}

// Fixed US Letter layout (SDD 3.2 "punch list report"); readable in any PDF viewer (NFR-10).
// Generating a report never changes ticket data (BR-12).
export function buildReport(input: ReportInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 50, bufferPages: true, info: { Title: `${input.projectName} – Punch List Report`, Author: 'SiteSync', Creator: 'SiteSync' } })
    const chunks: Buffer[] = []
    doc.on('data', chunk => chunks.push(chunk as Buffer))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
    const width = doc.page.width - 100
    const counts = Object.fromEntries(Object.keys(statusLabels).map(status => [status, input.tickets.filter(ticket => ticket.status === status).length]))

    doc.font('Helvetica-Bold').fontSize(18).text('SiteSync Punch List Report')
    doc.font('Helvetica').fontSize(10).fillColor('#333')
      .text(`Project: ${input.projectName}`)
      .text(`Generated: ${stamp(input.generatedAt, input.timezone)} by ${input.generatedBy} (${input.generatedRole})`)
      .text(`Filters: Status = ${input.filters.statuses} | Contractor = ${input.filters.contractor} | Sheet = ${input.filters.sheet}`)
      .text(`Summary: ${input.tickets.length} ${input.tickets.length === 1 ? 'ticket' : 'tickets'} (` +
        Object.entries(statusLabels).map(([key, label]) => `${label} ${counts[key]}`).join(', ') + `; overdue ${input.tickets.filter(ticket => ticket.overdue).length})`)
    doc.moveDown(0.5).moveTo(50, doc.y).lineTo(50 + width, doc.y).strokeColor('#999').stroke().moveDown(0.8)

    if (!input.tickets.length) {
      doc.font('Helvetica-Oblique').fontSize(12).fillColor('#000').text('No tickets match the selected filters.') // FR-28
    }
    input.tickets.forEach((ticket, index) => {
      if (doc.y > doc.page.height - 200) doc.addPage()
      const top = doc.y
      doc.fillColor('#000').font('Helvetica-Bold').fontSize(12).text(`#${index + 1}  ${ticket.title}`, { width: width - 120, continued: false })
      doc.font('Helvetica-Bold').fontSize(10).text(`Status: ${statusLabels[ticket.status]}`, 50 + width - 120, top, { width: 120, align: 'right' })
      doc.x = 50
      doc.font('Helvetica').fontSize(10).fillColor('#222')
        .text(`Assignee: ${ticket.assignee_label || 'Unassigned'}    Due: ${ticket.due_date || '—'}    Overdue: ${ticket.overdue ? 'Yes' : 'No'}`, 50, doc.y + 2, { width })
        .text(`Drawing: ${[ticket.sheet_number, ticket.sheet_title].filter(Boolean).join(' ')}, Page ${ticket.page_no}, (${ticket.x_norm.toFixed(2)}, ${ticket.y_norm.toFixed(2)})`, { width })
        .text(`Description: ${ticket.description || '(none)'}`, { width })
        .text(`Comments: ${ticket.comments.length}    Photos: ${ticket.photoCount}    Videos: ${ticket.videoCount}${ticket.videoCount ? ' (reference only)' : ''}`, { width })
      if (ticket.photos.length) {
        const y = doc.y + 4
        ticket.photos.slice(0, 3).forEach((photo, photoIndex) => {
          try { doc.image(photo, 50 + photoIndex * 130, y, { fit: [120, 90] }) } catch { /* unreadable thumbnail */ }
        })
        doc.y = y + 96
      }
      doc.moveDown(0.6).moveTo(50, doc.y).lineTo(50 + width, doc.y).strokeColor('#ddd').stroke().moveDown(0.6)
    })
    const range = doc.bufferedPageRange()
    for (let page = range.start; page < range.start + range.count; page++) {
      doc.switchToPage(page)
      doc.font('Helvetica').fontSize(8).fillColor('#666').text(`Page ${page + 1} of ${range.count}`, 50, doc.page.height - 40, { width, align: 'right', lineBreak: false })
    }
    doc.end()
  })
}
