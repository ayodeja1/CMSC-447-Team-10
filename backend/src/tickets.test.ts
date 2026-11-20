import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { harness, ids } from './testing/fake.js'

const base = { revision_id: ids.revision, page_no: 1, x_norm: 0.4, y_norm: 0.4, title: 'Crack', description: 'Patch it' }

test('managers create tickets assigned to project Contractors with due dates; bad assignees and dates are refused', async () => {
  const f = await harness()
  try {
    const created = await f.request('/api/tickets', 'manager', 'POST', { ...base, assignee_id: ids.contractor, due_date: '2026-12-01' })
    assert.equal(created.response.status, 201); assert.equal(created.json.ticket.assignee_id, ids.contractor); assert.equal(created.json.ticket.due_date, '2026-12-01')
    for (const extra of [{ assignee_id: ids.manager }, { assignee_id: ids.outsider }, { assignee_id: 'x' }, { due_date: '2026-02-30' }, { due_date: '12/01/2026' }]) {
      assert.equal((await f.request('/api/tickets', 'manager', 'POST', { ...base, ...extra })).response.status, 400, JSON.stringify(extra))
    }
    assert.equal((await f.request('/api/tickets', 'manager', 'POST', { ...base, assignee_id: null, due_date: null })).response.status, 201)
  } finally { await f.close() }
})

test('assignment and due dates change only by managers; contractors are denied', async () => {
  const f = await harness()
  try {
    const url = '/api/tickets/' + ids.ticket
    const moved = await f.request(url, 'manager', 'PATCH', { assignee_id: ids.peer, due_date: '2026-11-30' })
    assert.equal(moved.response.status, 200); assert.equal(moved.json.ticket.assignee_label, 'Pat Peer')
    assert.equal((await f.request(url, 'peer', 'PATCH', { due_date: '2027-01-01' })).response.status, 403)
    assert.equal((await f.request(url, 'peer', 'PATCH', { assignee_id: ids.contractor })).response.status, 403)
    assert.equal((await f.request(url, 'contractor')).response.status, 404) // no longer assigned
    assert.equal((await f.request(url, 'admin', 'PATCH', { assignee_id: null })).json.ticket.assignee_id, null)
    assert.equal((await f.request(url, 'admin', 'PATCH', { assignee_id: ids.admin })).response.status, 400)
  } finally { await f.close() }
})

test('ticket details include status history, project time zone and overdue flag', async () => {
  const f = await harness()
  try {
    const url = '/api/tickets/' + ids.ticket
    await f.request(url, 'manager', 'PATCH', { due_date: '2020-01-01' })
    await f.request(url, 'contractor', 'PATCH', { status: 'in_progress' })
    const details = await f.request(url, 'contractor')
    assert.equal(details.json.timezone, 'America/New_York'); assert.equal(details.json.ticket.overdue, true); assert.equal(details.json.projectName, 'Harbor House')
    assert.deepEqual(details.json.activity.map((entry: { new_status: string }) => entry.new_status), ['in_progress'])
    assert.equal(details.json.activity[0].actor_id, ids.contractor)
    await f.request(url, 'manager', 'PATCH', { status: 'closed' })
    assert.equal((await f.request(url, 'manager')).json.ticket.overdue, false)
  } finally { await f.close() }
})

test('All tickets: managers filter by status, contractor, sheet and overdue; contractors and non-members are denied', async () => {
  const f = await harness()
  try {
    await f.request('/api/tickets/' + ids.ticket, 'manager', 'PATCH', { due_date: '2020-01-01' })
    const path = '/api/projects/' + ids.project + '/tickets'
    assert.equal((await f.request(path, 'manager')).json.tickets.length, 2)
    assert.deepEqual((await f.request(path + '?contractor=' + ids.contractor, 'admin')).json.tickets.map((ticket: { id: string }) => ticket.id), [ids.ticket])
    assert.deepEqual((await f.request(path + '?contractor=unassigned', 'admin')).json.tickets.map((ticket: { id: string }) => ticket.id), [ids.unassigned])
    assert.deepEqual((await f.request(path + '?overdue=true', 'admin')).json.tickets.map((ticket: { id: string }) => ticket.id), [ids.ticket])
    assert.equal((await f.request(path + '?status=closed', 'admin')).json.tickets.length, 0)
    assert.equal((await f.request(path + '?sheet=' + ids.drawing, 'admin')).json.tickets.length, 2)
    assert.equal((await f.request(path + '?status=done', 'admin')).response.status, 400)
    assert.equal((await f.request(path + '?sheet=nope', 'admin')).response.status, 400)
    assert.equal((await f.request(path, 'contractor')).response.status, 403)
    assert.equal((await f.request(path, 'outsider')).response.status, 404)
    assert.equal((await f.request(path, 'pending')).response.status, 403)
  } finally { await f.close() }
})

test('contractor choices list only project Contractors and are manager-only', async () => {
  const f = await harness()
  try {
    const path = '/api/projects/' + ids.project + '/contractors'
    assert.deepEqual((await f.request(path, 'manager')).json.contractors.map((person: { id: string }) => person.id).sort(), [ids.contractor, ids.peer].sort())
    assert.equal((await f.request(path, 'contractor')).response.status, 403)
    assert.equal((await f.request(path, 'outsider')).response.status, 404)
  } finally { await f.close() }
})

test('My Tasks lists the Contractor’s assignments by due date with overdue flags; other roles are denied', async () => {
  const f = await harness()
  try {
    await f.request('/api/tickets', 'manager', 'POST', { ...base, assignee_id: ids.contractor, due_date: '2030-01-01' })
    await f.request('/api/tickets', 'manager', 'POST', { ...base, assignee_id: ids.contractor, due_date: '2020-01-01' })
    const tasks = (await f.request('/api/my-tasks', 'contractor')).json.tickets
    assert.deepEqual(tasks.map((task: { due_date: string | null }) => task.due_date), ['2020-01-01', '2030-01-01', null])
    assert.equal(tasks[0].overdue, true); assert.equal(tasks[0].project_name, 'Harbor House')
    assert.equal((await f.request('/api/my-tasks', 'peer')).json.tickets.length, 0)
    for (const as of ['manager', 'admin', 'pending']) assert.equal((await f.request('/api/my-tasks', as)).response.status, 403)
  } finally { await f.close() }
})

test('media: assigned contractors and managers upload photos (with thumbnails) and videos; others are denied', async () => {
  const f = await harness()
  try {
    const jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#88aaff' } }).jpeg().toBuffer()
    const send = (as: string, bytes: Buffer, type: string, name: string, ticket = ids.ticket) => f.raw('/api/tickets/' + ticket + '/media',
      { method: 'POST', headers: { authorization: 'Bearer ' + as, 'content-type': type, 'x-file-name': encodeURIComponent(name) }, body: new Uint8Array(bytes) })
    const photo = await send('contractor', jpeg, 'image/jpeg', 'door/../before.jpg')
    assert.equal(photo.status, 201)
    const { media } = await photo.json() as { media: { id: string; fileName: string; thumbnailUrl: string; storageKey?: string } }
    assert.equal(media.fileName, 'door_.._before.jpg'); assert.match(media.thumbnailUrl, /_thumb\.jpg/); assert.equal(media.storageKey, undefined)
    const thumb = [...f.store.objects.entries()].find(([key]) => key.endsWith('_thumb.jpg'))![1]
    assert.equal((await sharp(thumb.bytes).metadata()).width, 320)
    const mp4 = Buffer.concat([Buffer.from('\0\0\0\x18ftypisom', 'latin1'), Buffer.alloc(100)])
    assert.equal((await send('manager', mp4, 'video/mp4', 'walkthrough.mp4')).status, 201)
    assert.equal((await send('peer', jpeg, 'image/jpeg', 'x.jpg')).status, 404)
    assert.equal((await send('outsider', jpeg, 'image/jpeg', 'x.jpg')).status, 404)
    assert.equal((await send('contractor', jpeg, 'image/gif', 'x.gif')).status, 400)
    assert.equal((await send('contractor', mp4, 'image/jpeg', 'x.jpg')).status, 400)
    assert.equal((await send('contractor', Buffer.concat([jpeg, Buffer.alloc(10 * 1024 * 1024)]), 'image/jpeg', 'big.jpg')).status, 400)
    const list = (await f.request('/api/tickets/' + ids.ticket + '/media', 'contractor')).json.media
    assert.equal(list.length, 2)
    const full = await f.request('/api/media/' + media.id + '/url', 'manager')
    assert.match(full.json.url, /\.jpg\?expires=900$/)
    assert.equal((await f.request('/api/media/' + media.id + '/url', 'peer')).response.status, 404)
    assert.equal((await f.request('/api/tickets/' + ids.ticket + '/media', 'outsider')).response.status, 404)
  } finally { await f.close() }
})

test('a failed media insert removes the stored file and thumbnail', async () => {
  const f = await harness()
  try {
    f.store.failNextMedia = true
    const jpeg = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).jpeg().toBuffer()
    const response = await f.raw('/api/tickets/' + ids.ticket + '/media', { method: 'POST', headers: { authorization: 'Bearer contractor', 'content-type': 'image/jpeg' }, body: new Uint8Array(jpeg) })
    assert.equal(response.status, 403); assert.equal(f.store.objects.size, 0)
  } finally { await f.close() }
})
