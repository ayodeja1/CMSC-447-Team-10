import test from 'node:test'
import assert from 'node:assert/strict'
import { harness, origin } from './testing/fake.js'

const valid = { displayName: 'Pat', email: 'pat@example.test', password: 'long-enough-pw' }

test('sign-up validates input, normalizes fields and starts a Pending session when allowed', async () => {
  const f = await harness()
  try {
    const created = await f.request('/api/signup', undefined, 'POST', { displayName: '  Pat Lee ', email: ' New@Example.TEST ', password: 'long-enough-pw' }, { origin })
    assert.equal(created.response.status, 201)
    assert.deepEqual(created.json, { created: true, confirmationRequired: false, signedIn: true })
    const cookie = created.response.headers.get('set-cookie')!.split(';')[0]
    const me = await f.request('/api/me', undefined, 'GET', undefined, { cookie })
    assert.equal(me.json.user.status, 'pending'); assert.equal(me.json.user.email, 'new@example.test'); assert.equal(me.json.user.displayName, 'Pat Lee')
    assert.equal((await f.request('/api/projects', undefined, 'GET', undefined, { cookie })).response.status, 403)
    const pending = await f.request('/api/signup', undefined, 'POST', { ...valid, email: 'confirm@example.test' }, { origin })
    assert.deepEqual(pending.json, { created: true, confirmationRequired: true, signedIn: false })
    assert.equal(pending.response.headers.get('set-cookie'), null)
    const taken = await f.request('/api/signup', undefined, 'POST', { ...valid, email: 'admin@example.test' }, { origin })
    assert.equal(taken.response.status, 409); assert.equal(taken.json.error, 'An account with this email already exists.')
  } finally { await f.close() }
})

test('sign-up refuses cross-origin, role-carrying and invalid requests', async () => {
  const cases: [Record<string, unknown>, Record<string, string>?, number?][] = [
    [{}, { origin: 'https://other.example' }, 403],
    ...[{ role: 'admin' }, { role_id: 'x' }, { confirmPassword: 'long-enough-pw' }, { displayName: ' ' }, { displayName: 'x'.repeat(81) },
      { displayName: 'Bad\nName' }, { email: 'steve' }, { password: 'short12' }, { password: 'x'.repeat(73) }].map(extra => [extra] as [Record<string, unknown>]),
    [{ email: 'steve.smith@sites.com' }, undefined, 201],
  ]
  for (const [extra, headers = { origin }, expected = 400] of cases) {
    const f = await harness()
    try { assert.equal((await f.request('/api/signup', undefined, 'POST', { ...valid, ...extra }, headers)).response.status, expected, JSON.stringify(extra)) }
    finally { await f.close() }
  }
})

test('sign-up attempts are throttled separately from sign-in', async () => {
  const f = await harness()
  try {
    for (let i = 0; i < 5; i++) assert.equal((await f.request('/api/signup', undefined, 'POST', { ...valid, email: 'p' + i + '@example.test' }, { origin })).response.status, 201)
    const blocked = await f.request('/api/signup', undefined, 'POST', { ...valid, email: 'p9@example.test' }, { origin })
    assert.equal(blocked.response.status, 429); assert.match(blocked.json.error, /sign-up/)
    assert.equal((await f.request('/api/session', undefined, 'POST', { email: 'manager@example.test', password: 'test-only-password' }, { origin })).response.status, 200)
  } finally { await f.close() }
})

test('me reports identity for any signed-in account', async () => {
  const f = await harness()
  try {
    assert.equal((await f.request('/api/me')).response.status, 401)
    assert.equal((await f.request('/api/me', 'pending')).json.user.status, 'pending')
    assert.equal((await f.request('/api/me', 'denied')).json.user.status, 'denied')
    const admin = await f.request('/api/me', 'admin')
    assert.deepEqual(admin.json.user, { id: f.store.users.get('admin')!.id, email: 'admin@example.test', displayName: 'Ada Admin', role: 'admin', status: 'active' })
  } finally { await f.close() }
})

test('profile rename validates DV-15 and only changes the caller', async () => {
  const f = await harness()
  try {
    const renamed = await f.request('/api/me', 'contractor', 'PATCH', { displayName: '  Cam C. ' })
    assert.equal(renamed.response.status, 200); assert.equal(renamed.json.user.displayName, 'Cam C.')
    assert.equal(f.store.users.get('contractor')!.displayName, 'Cam C.')
    for (const data of [{ displayName: '' }, { displayName: 'x'.repeat(81) }, { displayName: 'a\u0007b' }, { displayName: 'ok', role: 'admin' }, { email: 'x@y.z' }]) {
      const result = await f.request('/api/me', 'contractor', 'PATCH', data)
      assert.equal(result.response.status, 400, JSON.stringify(data))
    }
    assert.equal((await f.request('/api/me', undefined, 'PATCH', { displayName: 'x' })).response.status, 401)
  } finally { await f.close() }
})

test('password change needs a session, valid length and is rate limited', async () => {
  const f = await harness()
  try {
    assert.equal((await f.request('/api/me/password', undefined, 'POST', { password: 'long-enough-pw' })).response.status, 401)
    assert.equal((await f.request('/api/me/password', 'manager', 'POST', { password: 'short' })).response.status, 400)
    assert.equal((await f.request('/api/me/password', 'manager', 'POST', { password: 'long-enough-pw', userId: 'x' })).response.status, 400)
    assert.equal((await f.request('/api/me/password', 'manager', 'POST', { password: 'long-enough-pw' })).response.status, 200)
    assert.deepEqual(f.store.passwords, [{ token: 'manager', password: 'long-enough-pw' }])
    for (let i = 0; i < 4; i++) await f.request('/api/me/password', 'manager', 'POST', { password: 'long-enough-pw' })
    assert.equal((await f.request('/api/me/password', 'manager', 'POST', { password: 'long-enough-pw' })).response.status, 429)
  } finally { await f.close() }
})

test('forgot password never reveals whether an email exists and is same-origin only', async () => {
  const f = await harness()
  try {
    for (const email of ['admin@example.test', 'nobody@example.test']) {
      const result = await f.request('/api/password/forgot', undefined, 'POST', { email }, { origin })
      assert.equal(result.response.status, 200); assert.deepEqual(result.json, { sent: true })
    }
    assert.deepEqual(f.store.resetEmails, ['admin@example.test', 'nobody@example.test'])
    assert.equal((await f.request('/api/password/forgot', undefined, 'POST', { email: 'bad' }, { origin })).response.status, 400)
    assert.equal((await f.request('/api/password/forgot', undefined, 'POST', { email: 'a@b.co' }, { origin: 'https://evil.example' })).response.status, 403)
    for (let i = 0; i < 2; i++) await f.request('/api/password/forgot', undefined, 'POST', { email: 'a@b.co' }, { origin })
    assert.equal((await f.request('/api/password/forgot', undefined, 'POST', { email: 'a@b.co' }, { origin })).response.status, 429)
  } finally { await f.close() }
})

test('password reset needs a well-formed recovery token and a valid password', async () => {
  const f = await harness()
  try {
    const token = 'eyJhbGciOiJIUzI1NiJ9.recovery-token-value.signature'
    assert.equal((await f.request('/api/password/reset', undefined, 'POST', { accessToken: token, password: 'new-password-1' }, { origin })).response.status, 200)
    assert.deepEqual(f.store.passwords.at(-1), { token, password: 'new-password-1' })
    assert.equal((await f.request('/api/password/reset', undefined, 'POST', { accessToken: 'expired-' + token, password: 'new-password-1' }, { origin })).response.status, 401)
    for (const data of [{ accessToken: 'short', password: 'new-password-1' }, { accessToken: token + ' x', password: 'new-password-1' }, { accessToken: token, password: 'short' }, { accessToken: token }]) {
      assert.equal((await f.request('/api/password/reset', undefined, 'POST', data, { origin })).response.status, 400, JSON.stringify(data))
    }
    assert.equal((await f.request('/api/password/reset', undefined, 'POST', { accessToken: token, password: 'new-password-1' }, { origin: 'https://evil.example' })).response.status, 403)
  } finally { await f.close() }
})
