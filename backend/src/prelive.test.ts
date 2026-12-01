// Pre-live audit regressions (docs/PRE-LIVE-AUDIT.md). Each test pins a bug or
// a production setting that the fake-backed feature tests could not catch.
import test from 'node:test'
import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import { createApp, normalizeOrigin } from './app.js'
import type { Gateway } from './contracts.js'
import { sessionCookie } from './sessions.js'
import { harness, origin } from './testing/fake.js'

async function serve(options: Parameters<typeof createApp>[1]) {
  const server: Server = await new Promise(resolve => { const s = createApp({} as Gateway, options).listen(0, '127.0.0.1', () => resolve(s)) })
  const address = server.address()
  const base = 'http://127.0.0.1:' + (typeof address === 'object' && address ? address.port : 0)
  return { base, close: () => new Promise<void>(resolve => server.close(() => resolve())) }
}

test('A-1: CLIENT_ORIGIN with a trailing slash or path still matches the browser Origin header', async () => {
  assert.equal(normalizeOrigin('https://sitesync.example/'), 'https://sitesync.example')
  assert.equal(normalizeOrigin(' https://sitesync.example/app '), 'https://sitesync.example')
  assert.throws(() => normalizeOrigin('ftp://sitesync.example'))
  const app = await serve({ origin: 'https://sitesync.example/' })
  try {
    const post = (from: string) => fetch(app.base + '/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: from }, body: '{}' })
    // Same origin passes the CSRF check and reaches input validation (400), a foreign one is refused (403).
    assert.equal((await post('https://sitesync.example')).status, 400)
    assert.equal((await post('https://evil.example')).status, 403)
    const preflight = await fetch(app.base + '/api/session', { method: 'OPTIONS', headers: { Origin: 'https://sitesync.example', 'Access-Control-Request-Method': 'POST' } })
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://sitesync.example')
    assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true')
    const foreign = await fetch(app.base + '/api/session', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } })
    assert.notEqual(foreign.headers.get('access-control-allow-origin'), 'https://evil.example')
  } finally { await app.close() }
})

test('A-2: confirmation and reset emails link back to CLIENT_ORIGIN, even when CLIENT_ORIGIN is unset', async () => {
  const previous = process.env.CLIENT_ORIGIN
  delete process.env.CLIENT_ORIGIN
  const f = await harness()
  try {
    assert.equal((await f.request('/api/signup', undefined, 'POST', { displayName: 'Pat', email: 'confirm-a2@example.test', password: 'long-enough-pw' }, { origin })).response.status, 201)
    assert.equal((await f.request('/api/password/forgot', undefined, 'POST', { email: 'a2@example.test' }, { origin })).response.status, 200)
    assert.deepEqual(f.store.redirects, [origin + '/signin', origin + '/reset-password'])
  } finally { await f.close(); if (previous !== undefined) process.env.CLIENT_ORIGIN = previous }
})

test('A-3: session cookie is HttpOnly, SameSite=Strict, scoped to /api, and Secure only when configured', () => {
  const production = sessionCookie('x'.repeat(43), 3600, true)
  for (const part of ['HttpOnly', 'SameSite=Strict', 'Path=/api', 'Max-Age=3600', 'Secure']) assert.ok(production.split('; ').includes(part), part)
  // Plain-http localhost must not get Secure, or browsers drop the cookie.
  assert.ok(!sessionCookie('x'.repeat(43), 3600, false).includes('Secure'))
  assert.match(sessionCookie('', 0, true), /Max-Age=0/)
})

test('A-4: production cookies default to Secure when NODE_ENV=production', async () => {
  const previous = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  const app = await serve({ origin })
  try {
    const signOut = await fetch(app.base + '/api/session', { method: 'DELETE', headers: { Origin: origin } })
    assert.match(signOut.headers.get('set-cookie') || '', /; Secure/)
  } finally { await app.close(); process.env.NODE_ENV = previous }
})

test('A-8: one origin serves the built frontend (SPA fallback) and the JSON API side by side', async () => {
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = await mkdtemp(join(tmpdir(), 'sitesync-dist-'))
  await mkdir(join(dir, 'assets'))
  await writeFile(join(dir, 'index.html'), '<!doctype html><title>SiteSync</title>')
  await writeFile(join(dir, 'assets', 'app-abc123.js'), 'console.log(1)')
  assert.throws(() => createApp({} as Gateway, { origin, staticDir: join(dir, 'assets') }), /index\.html/)
  const app = await serve({ origin, staticDir: dir })
  try {
    for (const path of ['/', '/signin', '/projects/123/sheets/456']) {
      const page = await fetch(app.base + path, { headers: { accept: 'text/html' } })
      assert.equal(page.status, 200, path); assert.match(await page.text(), /<title>SiteSync/); assert.equal(page.headers.get('cache-control'), 'no-cache')
    }
    const asset = await fetch(app.base + '/assets/app-abc123.js')
    assert.equal(asset.status, 200); assert.match(asset.headers.get('cache-control') || '', /immutable/)
    assert.equal((await fetch(app.base + '/assets/missing.js')).status, 404)
    const api = await fetch(app.base + '/api/nope', { headers: { accept: 'text/html' } })
    assert.equal(api.status, 404); assert.deepEqual(await api.json(), { error: 'API route not found' })
    assert.deepEqual(await (await fetch(app.base + '/health')).json(), { status: 'ok', service: 'sitesync-backend' })
    assert.equal((await fetch(app.base + '/projects', { method: 'POST', headers: { accept: 'text/html' } })).status, 404)
  } finally { await app.close() }
})
