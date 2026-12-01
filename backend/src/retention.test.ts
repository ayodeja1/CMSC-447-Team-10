// Report retention script (backend/scripts/cleanup-reports.mjs) against the mock Supabase server.
import test from 'node:test'
import assert from 'node:assert/strict'
// @ts-expect-error plain .mjs script without type declarations
import { cleanupReports } from '../scripts/cleanup-reports.mjs'
import { mockSupabase } from './testing/mockSupabase.js'

const session = { access_token: 'admin-token', token_type: 'bearer', expires_in: 3600, expires_at: 9999999999, refresh_token: 'r', user: { id: 'u', aud: 'authenticated', role: 'authenticated' } }

test('retention script lists expired reports as the Admin and deletes them through the Storage API', async () => {
  const expired = Array.from({ length: 150 }, (_, i) => ({ name: `p/${i}.pdf`, created_at: '2026-01-01T00:00:00Z' }))
  const mock = await mockSupabase(call => {
    if (call.path === '/auth/v1/token') return { body: session }
    if (call.path === '/auth/v1/logout') return { status: 204, body: {} }
    if (call.path === '/rest/v1/rpc/expired_reports') { assert.equal(call.authorization, 'Bearer admin-token'); assert.deepEqual(call.body, { retention_days: 30 }); return { body: expired } }
    if (call.method === 'DELETE' && call.path === '/storage/v1/object/reports') {
      assert.equal(call.authorization, 'Bearer admin-token')
      return { body: (call.body as { prefixes: string[] }).prefixes.map(name => ({ name })) }
    }
  })
  try {
    const lines: string[] = []
    const result = await cleanupReports({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY, email: 'a@example.test', password: 'pw', log: (line: string) => lines.push(line) })
    assert.deepEqual(result, { expired: 150, deleted: 150 })
    assert.equal(mock.calls.filter(call => call.method === 'DELETE').length, 2) // batches of 100
    const dry = await cleanupReports({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY, email: 'a@example.test', password: 'pw', dryRun: true, log: () => undefined })
    assert.deepEqual(dry, { expired: 150, deleted: 0 })
    assert.equal(mock.calls.filter(call => call.method === 'DELETE').length, 2)
  } finally { await mock.close() }
})

test('retention script refuses secret keys, missing credentials and non-Admin accounts', async () => {
  await assert.rejects(cleanupReports({ url: 'http://x', key: 'sb_secret_x', email: 'a', password: 'b' }), /publishable/)
  await assert.rejects(cleanupReports({ url: 'http://x', key: 'sb_publishable_x' }), /CLEANUP_ADMIN_EMAIL/)
  const mock = await mockSupabase(call => {
    if (call.path === '/auth/v1/token') return { body: session }
    if (call.path === '/auth/v1/logout') return { status: 204, body: {} }
    if (call.path === '/rest/v1/rpc/expired_reports') return { status: 403, body: { code: '42501', message: 'Admin access required' } }
  })
  try {
    await assert.rejects(cleanupReports({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY, email: 'pm@example.test', password: 'pw', log: () => undefined }), /Admin/)
    assert.equal(mock.calls.some(call => call.method === 'DELETE' && call.path.startsWith('/storage')), false)
  } finally { await mock.close() }
})
