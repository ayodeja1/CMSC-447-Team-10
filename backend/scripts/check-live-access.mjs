import 'dotenv/config'
import assert from 'node:assert/strict'

// Opt-in network check: npm run check:live-denials from backend/.
// Uses a publishable key and performs only GET requests. No rows or keys logged.
const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_PUBLISHABLE_KEY
assert.ok(url && new URL(url).protocol === 'https:', 'Configure an HTTPS Supabase URL')
assert.ok(key?.startsWith('sb_publishable_'), 'This probe requires a publishable key')
const results = []
for (const [table, column] of Object.entries({ roles: 'role_id', users: 'user_id', project_memberships: 'project_id', projects: 'project_id', drawings: 'drawing_id', drawing_revisions: 'revision_id', tickets: 'ticket_id', comments: 'comment_id' })) {
  const response = await fetch(new URL('/rest/v1/' + table + '?select=' + column + '&limit=1', url), {
    headers: { apikey: key }, signal: AbortSignal.timeout(15000),
  })
  const body = await response.json()
  assert.ok([401,403].includes(response.status) && body.code === '42501', table + ': expected anonymous privilege denial')
  results.push({ check: 'anonymous ' + table, status: response.status, code: body.code })
}
const invalid = await fetch(new URL('/auth/v1/user', url), {
  headers: { apikey: key, Authorization: 'Bearer invalid-test-token' }, signal: AbortSignal.timeout(15000),
})
const invalidBody = await invalid.json()
assert.ok([401,403].includes(invalid.status) && invalidBody.error_code === 'bad_jwt', 'Invalid session must be rejected by real Auth')
results.push({ check: 'invalid Auth token', status: invalid.status })
const privateSchema = await fetch(new URL('/rest/v1/tickets?select=ticket_id&limit=1', url), {
  headers: { apikey: key, 'Accept-Profile': 'sitesync_authz' }, signal: AbortSignal.timeout(15000),
})
const privateBody = await privateSchema.json()
assert.equal(privateSchema.status, 406, 'Private helper schema must not be exposed')
assert.equal(privateBody.code, 'PGRST106')
results.push({ check: 'helper schema not exposed', status: privateSchema.status, code: privateBody.code })
console.log(JSON.stringify({ passed: results.length, results }, null, 2))
console.log('These denial checks do not verify signed-in role workflows.')
