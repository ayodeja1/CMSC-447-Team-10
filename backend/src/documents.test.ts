import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import { harness, ids } from './testing/fake.js'

type Harness = Awaited<ReturnType<typeof harness>>
const pdfBytes = async () => { const doc = await PDFDocument.create(); doc.addPage(); return Buffer.from(await doc.save()) }
const sendDocument = (f: Harness, as: string, bytes: Buffer, type: string, name: string, project = ids.project) =>
  f.raw(`/api/projects/${project}/documents`, { method: 'POST', headers: { authorization: 'Bearer ' + as, 'content-type': type, 'x-file-name': encodeURIComponent(name) }, body: new Uint8Array(bytes) })

test('managers upload, list and delete documents; members download; others are denied', async () => {
  const f = await harness()
  try {
    const uploaded = await sendDocument(f, 'manager', await pdfBytes(), 'application/pdf', 'Spec Book.pdf')
    assert.equal(uploaded.status, 201)
    const { document } = await uploaded.json() as { document: { id: string; fileName: string; storageKey?: string } }
    assert.equal(document.fileName, 'Spec Book.pdf'); assert.equal(document.storageKey, undefined)
    assert.equal((await sendDocument(f, 'admin', Buffer.from('a,b\n1,2\n'), 'text/csv', 'punch.csv')).status, 201)
    assert.equal((await f.request(`/api/projects/${ids.project}/documents`, 'contractor')).json.documents.length, 2)
    assert.match((await f.request(`/api/documents/${document.id}/url`, 'contractor')).json.url, /download=Spec%20Book\.pdf/)
    assert.equal((await sendDocument(f, 'contractor', await pdfBytes(), 'application/pdf', 'x.pdf')).status, 403)
    assert.equal((await sendDocument(f, 'outsider', await pdfBytes(), 'application/pdf', 'x.pdf')).status, 404)
    assert.equal((await sendDocument(f, 'manager', await pdfBytes(), 'application/pdf', 'x.pdf', ids.archived)).status, 409)
    assert.equal((await sendDocument(f, 'manager', Buffer.from('MZ\x90\0'), 'application/x-msdownload', 'x.exe')).status, 400)
    assert.equal((await sendDocument(f, 'manager', Buffer.from('\0\0binary'), 'text/plain', 'x.txt')).status, 400)
    assert.equal((await f.request(`/api/documents/${document.id}/url`, 'outsider')).response.status, 404)
    assert.equal((await f.request(`/api/projects/${ids.project}/documents`, 'outsider')).response.status, 404)
    assert.equal((await f.request(`/api/documents/${document.id}`, 'contractor', 'DELETE')).response.status, 403)
    assert.equal((await f.request(`/api/documents/${document.id}`, 'manager', 'DELETE')).response.status, 200)
    assert.equal((await f.request(`/api/projects/${ids.project}/documents`, 'manager')).json.documents.length, 1)
    assert.ok(![...f.store.objects.keys()].some(key => key.includes(document.id)))
  } finally { await f.close() }
})

test('notifications: only the signed-in user’s list, unread count and mark-as-read', async () => {
  const f = await harness()
  try {
    f.store.notifications.push(
      { id: '90000000-0000-4000-8000-000000000001', userId: ids.contractor, kind: 'ticket_assigned', projectId: ids.project, ticketId: ids.ticket, message: 'Ticket assigned to you: Repair door', readAt: null, createdAt: 'now' },
      { id: '90000000-0000-4000-8000-000000000002', userId: ids.contractor, kind: 'comment_added', projectId: ids.project, ticketId: ids.ticket, message: 'New comment', readAt: null, createdAt: 'now' },
      { id: '90000000-0000-4000-8000-000000000003', userId: ids.peer, kind: 'comment_added', projectId: ids.project, ticketId: ids.ticket, message: 'Other', readAt: null, createdAt: 'now' })
    assert.equal((await f.request('/api/notifications', 'contractor')).json.notifications.length, 2)
    assert.equal((await f.request('/api/notifications/unread-count', 'contractor')).json.count, 2)
    assert.equal((await f.request('/api/notifications/read', 'contractor', 'POST', { ids: ['90000000-0000-4000-8000-000000000003'] })).json.marked, 0)
    assert.equal((await f.request('/api/notifications/read', 'contractor', 'POST', { ids: ['90000000-0000-4000-8000-000000000001'] })).json.marked, 1)
    assert.equal((await f.request('/api/notifications/read', 'contractor', 'POST', { all: true })).json.marked, 1)
    assert.equal((await f.request('/api/notifications/unread-count', 'peer')).json.count, 1)
    for (const data of [{}, { all: false }, { ids: [] }, { ids: ['nope'] }, { all: true, ids: [] }]) assert.equal((await f.request('/api/notifications/read', 'contractor', 'POST', data)).response.status, 400)
    assert.equal((await f.request('/api/notifications')).response.status, 401)
    assert.equal((await f.request('/api/notifications', 'pending')).response.status, 403)
  } finally { await f.close() }
})

test('reports: managers export a filtered PDF that is stored and downloaded; contractors are denied', async () => {
  const f = await harness()
  try {
    const thumb = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#4477aa' } }).jpeg().toBuffer()
    f.store.objects.set('media/p/t/m_thumb.jpg', { bytes: thumb, contentType: 'image/jpeg' })
    f.store.media.push({ id: 'm', ticketId: ids.ticket, uploadedBy: ids.contractor, uploaderLabel: 'Cam', mediaType: 'photo', mimeType: 'image/jpeg', fileName: 'a.jpg', sizeBytes: 1, createdAt: 'now', storageKey: 'p/t/m.jpg', thumbnailKey: 'p/t/m_thumb.jpg' })
    const path = `/api/projects/${ids.project}/reports`
    const report = await f.request(path, 'manager', 'POST', { statuses: ['open'], contractorId: ids.contractor })
    assert.equal(report.response.status, 200); assert.equal(report.response.headers.get('content-type'), 'application/pdf')
    assert.equal(report.response.headers.get('x-ticket-count'), '1'); assert.equal(report.response.headers.get('x-report-stored'), 'true')
    assert.match(report.response.headers.get('content-disposition')!, /attachment; filename="Harbor House punch list/)
    const bytes = Buffer.from(report.json as ArrayBuffer)
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
    assert.ok([...f.store.objects.keys()].some(key => key.startsWith(`reports/${ids.project}/`)))
    const empty = await f.request(path, 'admin', 'POST', { statuses: ['closed'] })
    assert.equal(empty.response.status, 200); assert.equal(empty.response.headers.get('x-ticket-count'), '0')
    assert.equal((await f.request(path, 'contractor', 'POST', {})).response.status, 403)
    assert.equal((await f.request(path, 'outsider', 'POST', {})).response.status, 404)
    for (const data of [{ statuses: ['done'] }, { statuses: 'open' }, { contractorId: 'x' }, { sheetId: 'x' }, { format: 'docx' }]) {
      assert.equal((await f.request(path, 'manager', 'POST', data)).response.status, 400, JSON.stringify(data))
    }
    const before = JSON.stringify([...f.store.tickets.values()])
    await f.request(path, 'manager', 'POST', {})
    assert.equal(JSON.stringify([...f.store.tickets.values()]), before) // BR-12: reports never change tickets
  } finally { await f.close() }
})

test('a report still downloads when storing the copy fails', async () => {
  const f = await harness((gateway) => ({ ...gateway, async uploadObject() { throw new Error('storage down') } }))
  try {
    const report = await f.request(`/api/projects/${ids.project}/reports`, 'manager', 'POST', {})
    assert.equal(report.response.status, 200); assert.equal(report.response.headers.get('x-report-stored'), 'false')
  } finally { await f.close() }
})
