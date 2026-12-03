import test from 'node:test'
import assert from 'node:assert/strict'
import { supabaseGateway } from './gateway.js'
import { mockSupabase, rows } from './testing/mockSupabase.js'

const project = '66666666-6666-4666-8666-666666666666', drawing = '77777777-7777-4777-8777-777777777777', ticket = '33333333-3333-4333-8333-333333333333', user = '44444444-4444-4444-8444-444444444444'
const ticketRow = { ticket_id: ticket, revision_id: 'r', page_no: 1, x_norm: 0.1, y_norm: 0.2, title: 'T', description: 'D', status: 'Review', creator_id: user, assignee_id: null, due_date: '2026-11-30',
  revision: { drawing: { drawing_id: drawing, project_id: project, title: 'L1', sheet_number: 'A-1' } }, comments: [] }

test('project tickets filter through the inner project join; people, activity and media map to API shapes', async () => {
  const mock = await mockSupabase(call => {
    if (call.path === '/rest/v1/tickets') return rows(call, [ticketRow])
    if (call.path === '/rest/v1/project_memberships') return rows(call, [{ user: { user_id: user, display_name: 'Cam', is_active: true, role: { name: 'Contractor' } } }, { user: { user_id: 'x', display_name: 'Pend', is_active: true, role: { name: 'Pending' } } }])
    if (call.path === '/rest/v1/ticket_activity') return rows(call, [{ activity_id: 'a', actor_id: user, old_status: 'In Progress', new_status: 'Review', occurred_at: 'now', actor: { display_name: 'Cam' } }])
    if (call.path === '/rest/v1/media') return rows(call, [{ media_id: 'm', ticket_id: ticket, uploaded_by: user, storage_key: 'k', thumbnail_key: null, media_type: 'Video', mime_type: 'video/mp4', file_name: 'w.mp4', size_bytes: 5, created_at: 'now', uploader: { display_name: 'Cam' } }])
    return undefined
  })
  try {
    const [found] = await supabaseGateway.listProjectTickets('t', project)
    assert.equal(found.status, 'ready_for_review'); assert.equal(found.due_date, '2026-11-30')
    const call = mock.calls.find(item => item.path === '/rest/v1/tickets')!
    assert.equal(call.query.get('revision.drawing.project_id'), 'eq.' + project); assert.match(call.query.get('select')!, /!inner/)
    assert.deepEqual(await supabaseGateway.projectPeople('t', project), [{ id: user, displayName: 'Cam', role: 'contractor' }])
    assert.deepEqual((await supabaseGateway.listActivity('t', ticket))[0], { id: 'a', actor_id: user, actor_label: 'Cam', old_status: 'in_progress', new_status: 'ready_for_review', occurred_at: 'now' })
    const [media] = await supabaseGateway.listMedia('t', ticket)
    assert.equal(media.mediaType, 'video'); assert.equal(media.uploaderLabel, 'Cam')
  } finally { await mock.close() }
})
