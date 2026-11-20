import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { harness, ids, origin } from './testing/fake.js'
import { sniff } from './files.js'

async function pdf(pages = 2) {
  const document = await PDFDocument.create()
  for (let i = 0; i < pages; i++) document.addPage([200, 100])
  return Buffer.from(await document.save())
}
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)])
const upload = (f: Awaited<ReturnType<typeof harness>>, as: string, sheetId: string, bytes: Buffer, type: string, name = 'plan.pdf') =>
  f.raw('/api/drawings?sheetId=' + sheetId, { method: 'POST', headers: { authorization: 'Bearer ' + as, 'content-type': type, 'x-file-name': encodeURIComponent(name) }, body: new Uint8Array(bytes) })

test('members list project sheets grouped data; non-members and waiting users cannot', async () => {
  const f = await harness()
  try {
    const sheets = (await f.request('/api/projects/' + ids.project + '/sheets', 'contractor')).json.sheets
    assert.equal(sheets.length, 1); assert.equal(sheets[0].discipline, 'Architectural'); assert.equal(sheets[0].revisions[0].id, ids.revision)
    assert.equal((await f.request('/api/projects/' + ids.project, 'contractor')).json.project.name, 'Harbor House')
    assert.equal((await f.request('/api/projects/' + ids.project + '/sheets', 'outsider')).response.status, 404)
    assert.equal((await f.request('/api/projects/' + ids.project + '/sheets', 'pending')).response.status, 403)
    assert.equal((await f.request('/api/sheets/' + ids.otherDrawing, 'admin')).response.status, 404)
    assert.equal((await f.request('/api/projects/not-a-uuid/sheets', 'admin')).response.status, 400)
  } finally { await f.close() }
})

test('only Project Managers and Admins add sheets, with discipline and unique numbers', async () => {
  const f = await harness()
  try {
    const path = '/api/projects/' + ids.project + '/sheets'
    const created = await f.request(path, 'manager', 'POST', { title: ' Framing Plan ', sheetNumber: 'S-101', discipline: 'Structural' })
    assert.equal(created.response.status, 201); assert.equal(created.json.sheet.title, 'Framing Plan')
    assert.equal((await f.request(path, 'manager', 'POST', { title: 'Dup', sheetNumber: 'S-101', discipline: 'Structural' })).response.status, 409)
    assert.equal((await f.request(path, 'contractor', 'POST', { title: 'X', discipline: 'General' })).response.status, 403)
    assert.equal((await f.request(path, 'outsider', 'POST', { title: 'X', discipline: 'General' })).response.status, 404)
    assert.equal((await f.request('/api/projects/' + ids.archived + '/sheets', 'manager', 'POST', { title: 'X', discipline: 'General' })).response.status, 409)
    for (const data of [{ title: '', discipline: 'General' }, { title: 'x'.repeat(121), discipline: 'General' }, { title: 'X', discipline: 'Interior' }, { title: 'X', discipline: 'General', sheetNumber: 'x'.repeat(21) }, { title: 'X', discipline: 'General', projectId: ids.otherProject }]) {
      assert.equal((await f.request(path, 'manager', 'POST', data)).response.status, 400, JSON.stringify(data))
    }
  } finally { await f.close() }
})

test('drawing uploads store the file first, count PDF pages and return a new revision', async () => {
  const f = await harness()
  try {
    const response = await upload(f, 'manager', ids.drawing, await pdf(3), 'application/pdf')
    assert.equal(response.status, 201)
    const { revision } = await response.json() as { revision: { id: string; revisionNo: number; pageCount: number } }
    assert.equal(revision.revisionNo, 2); assert.equal(revision.pageCount, 3)
    const stored = [...f.store.objects.keys()]
    assert.equal(stored.length, 1); assert.match(stored[0], new RegExp(`^drawings/${ids.project}/${ids.drawing}/rev-2-[0-9a-f-]{36}\\.pdf$`))
    const image = await upload(f, 'admin', ids.drawing, png, 'image/png', 'scan.png')
    assert.equal(image.status, 201); assert.equal((await image.json() as { revision: { pageCount: number } }).revision.pageCount, 1)
    const file = await f.request('/api/revisions/' + revision.id + '/file', 'contractor')
    assert.equal(file.json.pageCount, 3); assert.equal(file.json.expiresIn, 900); assert.match(file.json.url, /expires=900/)
  } finally { await f.close() }
})

test('uploads reject wrong roles, spoofed or unsupported types, empty and oversized files', async () => {
  const f = await harness()
  try {
    assert.equal((await upload(f, 'contractor', ids.drawing, await pdf(), 'application/pdf')).status, 403)
    assert.equal((await upload(f, 'outsider', ids.drawing, await pdf(), 'application/pdf')).status, 404)
    assert.equal((await upload(f, 'manager', ids.archivedDrawing, await pdf(), 'application/pdf')).status, 409)
    const spoofed = await upload(f, 'manager', ids.drawing, png, 'application/pdf')
    assert.equal(spoofed.status, 400); assert.equal((await spoofed.json() as { error: string }).error, 'Unsupported file; the current drawing stays open.')
    assert.equal((await upload(f, 'manager', ids.drawing, Buffer.from('GIF89a....'), 'image/gif', 'a.gif')).status, 400)
    assert.equal((await upload(f, 'manager', ids.drawing, Buffer.alloc(0), 'application/pdf')).status, 400)
    assert.equal((await upload(f, 'manager', ids.drawing, Buffer.from('%PDF-1.7 broken'), 'application/pdf')).status, 400)
    assert.equal((await upload(f, 'manager', ids.drawing, Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(51 * 1024 * 1024)]), 'application/pdf')).status, 413)
    assert.equal(f.store.objects.size, 0)
  } finally { await f.close() }
})

test('a failed revision insert removes the uploaded file', async () => {
  const f = await harness()
  try {
    f.store.failNextRevision = true
    assert.equal((await upload(f, 'manager', ids.drawing, await pdf(), 'application/pdf')).status, 403)
    assert.equal(f.store.objects.size, 0)
  } finally { await f.close() }
})

test('signed drawing URLs require membership', async () => {
  const f = await harness()
  try {
    assert.equal((await f.request('/api/revisions/' + ids.revision + '/file', 'outsider')).response.status, 404)
    assert.equal((await f.request('/api/revisions/' + ids.revision + '/file')).response.status, 401)
    assert.equal((await f.request('/api/revisions/' + ids.otherRevision + '/file', 'outsider')).response.status, 200)
  } finally { await f.close() }
})

test('content sniffing recognises the supported formats', async () => {
  assert.equal(sniff(await pdf()), 'application/pdf'); assert.equal(sniff(png), 'image/png')
  assert.equal(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
  assert.equal(sniff(Buffer.from('\0\0\0\x18ftypheic....', 'latin1')), 'image/heic')
  assert.equal(sniff(Buffer.from('\0\0\0\x18ftypisom....', 'latin1')), 'video/mp4')
  assert.equal(sniff(Buffer.from('\0\0\0\x14ftypqt  ....', 'latin1')), 'video/quicktime')
  assert.equal(sniff(Buffer.from('hello')), null)
  void origin
})
