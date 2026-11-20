import test from 'node:test'
import assert from 'node:assert/strict'
import { ApiError } from './contracts.js'
import { supabaseGateway } from './gateway.js'
import { mockSupabase, rows } from './testing/mockSupabase.js'

const project = '66666666-6666-4666-8666-666666666666', drawing = '77777777-7777-4777-8777-777777777777'

test('sheets map revisions newest first; uploads and signed URLs use the Storage API with the user token', async () => {
  let denyUpload = false
  const mock = await mockSupabase(call => {
    if (call.path === '/rest/v1/drawings') return rows(call, [{ drawing_id: drawing, project_id: project, title: 'L1', sheet_number: 'A-101', discipline: 'Architectural', created_at: 'now',
      revisions: [{ revision_id: 'r1', revision_no: 1, page_count: 1, mime_type: 'application/pdf', size_bytes: 10, created_at: 'a', uploaded_by: null }, { revision_id: 'r2', revision_no: 2, page_count: 3, mime_type: 'application/pdf', size_bytes: 20, created_at: 'b', uploaded_by: null }] }])
    if (call.path.startsWith('/storage/v1/object/drawings/')) return denyUpload ? { status: 403, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } } : { body: { Key: 'drawings/x' } }
    if (call.path.startsWith('/storage/v1/object/sign/drawings/')) return { body: { signedURL: '/object/sign/drawings/x?token=abc' } }
    return undefined
  })
  try {
    const [sheet] = await supabaseGateway.listSheets('user-token', project)
    assert.deepEqual(sheet.revisions.map(revision => revision.revisionNo), [2, 1]); assert.equal(sheet.discipline, 'Architectural')
    await supabaseGateway.uploadObject('user-token', 'drawings', `${project}/${drawing}/rev-3.pdf`, Buffer.from('%PDF-'), 'application/pdf')
    const upload = mock.calls.find(call => call.path.startsWith('/storage/v1/object/drawings/'))!
    assert.equal(upload.path, `/storage/v1/object/drawings/${project}/${drawing}/rev-3.pdf`); assert.equal(upload.authorization, 'Bearer user-token'); assert.equal(upload.raw.toString(), '%PDF-')
    assert.match(await supabaseGateway.signedUrl('user-token', 'drawings', 'x', 900), /token=abc/)
    assert.equal((mock.calls.at(-1)!.body as { expiresIn: number }).expiresIn, 900)
    denyUpload = true
    await assert.rejects(supabaseGateway.uploadObject('user-token', 'drawings', 'x', Buffer.from('%PDF-'), 'application/pdf'), error => error instanceof ApiError && error.status === 403)
  } finally { await mock.close() }
})
