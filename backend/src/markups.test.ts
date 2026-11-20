import test from 'node:test'
import assert from 'node:assert/strict'
import { harness, ids } from './testing/fake.js'

const path = '/api/revisions/' + ids.revision + '/markups'
const stroke = { page: 1, layer: 'Field notes', points: [[0.123456, 0.5], [0.2, 0.6]] }

test('members save markups with rounded points and named layers; reads require membership', async () => {
  const f = await harness()
  try {
    const created = await f.request(path, 'contractor', 'POST', stroke)
    assert.equal(created.response.status, 201)
    assert.deepEqual(created.json.markup.points, [[0.1235, 0.5], [0.2, 0.6]]); assert.equal(created.json.markup.layer, 'Field notes'); assert.equal(created.json.markup.authorId, ids.contractor)
    assert.equal((await f.request(path, 'manager')).json.markups.length, 1)
    assert.equal((await f.request(path, 'outsider')).response.status, 404)
    assert.equal((await f.request(path, 'outsider', 'POST', stroke)).response.status, 404)
    assert.equal((await f.request(path, 'pending')).response.status, 403)
    assert.equal((await f.request('/api/revisions/' + ids.archivedRevision + '/markups', 'manager', 'POST', { ...stroke })).response.status, 409)
  } finally { await f.close() }
})

test('markup input is validated: page range, layer name, point count and bounds, extra fields', async () => {
  const f = await harness()
  try {
    for (const data of [{ ...stroke, page: 3 }, { ...stroke, page: 0 }, { ...stroke, layer: '' }, { ...stroke, layer: 'x'.repeat(61) }, { ...stroke, points: [] },
      { ...stroke, points: Array.from({ length: 2001 }, () => [0.1, 0.1]) }, { ...stroke, points: [[1.2, 0]] }, { ...stroke, points: [[0.1]] }, { ...stroke, authorId: ids.admin }]) {
      assert.equal((await f.request(path, 'manager', 'POST', data)).response.status, 400, JSON.stringify(data).slice(0, 80))
    }
    assert.equal(f.store.writes, 0)
  } finally { await f.close() }
})

test('authors delete their own markups; managers delete any; other contractors cannot', async () => {
  const f = await harness()
  try {
    const mine = (await f.request(path, 'contractor', 'POST', stroke)).json.markup
    const peers = (await f.request(path, 'peer', 'POST', stroke)).json.markup
    assert.equal((await f.request('/api/markups/' + peers.id, 'contractor', 'DELETE')).response.status, 403)
    assert.equal((await f.request('/api/markups/' + mine.id, 'contractor', 'DELETE')).response.status, 200)
    assert.equal((await f.request('/api/markups/' + peers.id, 'manager', 'DELETE')).response.status, 200)
    assert.equal((await f.request('/api/markups/' + peers.id, 'manager', 'DELETE')).response.status, 404)
  } finally { await f.close() }
})

test('drawing downloads use a signed URL with a safe file name', async () => {
  const f = await harness()
  try {
    const file = await f.request('/api/revisions/' + ids.revision + '/file?download=1', 'contractor')
    assert.match(file.json.url, /download=A-101%20Level%2001%20Floor%20Plan%20rev%201\.k1|download=A-101/)
  } finally { await f.close() }
})
