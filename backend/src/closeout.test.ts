// Close-out evidence for SCRUM-65, SCRUM-66 and SCRUM-90 (docs/JIRA-EVIDENCE.md):
// the cases the earlier feature tests did not cover.
import test from 'node:test'
import assert from 'node:assert/strict'
import type { Request } from 'express'
import { supabaseGateway } from './gateway.js'
import { ApiError } from './contracts.js'
import { fileKinds, readUpload, type FileKind } from './files.js'
import { mockSupabase } from './testing/mockSupabase.js'
import { harness, ids } from './testing/fake.js'

const user = { id: '00000000-0000-4000-8000-000000000099', aud: 'authenticated', role: 'authenticated', email: 'taken@example.test' }

test('SCRUM-66: a repeat sign-up hidden by email confirmation (no identities) is reported as a duplicate email', async () => {
  const mock = await mockSupabase(() => ({ status: 200, body: { ...user, identities: [] } }))
  try {
    await assert.rejects(supabaseGateway.signUp('taken@example.test', 'long-enough-pw', 'Pat', 'http://127.0.0.1:5173/signin'),
      error => error instanceof ApiError && error.status === 409 && error.message === 'An account with this email already exists.')
  } finally { await mock.close() }
  const fresh = await mockSupabase(() => ({ status: 200, body: { ...user, identities: [{ id: 'i', provider: 'email' }] } }))
  try {
    assert.deepEqual(await supabaseGateway.signUp('new@example.test', 'long-enough-pw', 'Pat', 'http://127.0.0.1:5173/signin'), { confirmationRequired: true })
  } finally { await fresh.close() }
})

test('SCRUM-65: signing in before confirming the email explains what to do instead of "incorrect password"', async () => {
  const mock = await mockSupabase(() => ({ status: 400, body: { code: 'email_not_confirmed', error_code: 'email_not_confirmed', msg: 'Email not confirmed' } }))
  try {
    await assert.rejects(supabaseGateway.signIn('new@example.test', 'long-enough-pw'),
      error => error instanceof ApiError && error.status === 403 && /Confirm your email/.test(error.message))
  } finally { await mock.close() }
  const wrong = await mockSupabase(() => ({ status: 400, body: { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' } }))
  try {
    await assert.rejects(supabaseGateway.signIn('new@example.test', 'nope-nope-nope'), error => error instanceof ApiError && error.status === 401 && error.message === 'Incorrect email or password.')
  } finally { await wrong.close() }
})

// Minimal request double for readUpload.
const upload = (type: string, bytes: Buffer) => ({ header: (name: string) => (name.toLowerCase() === 'content-type' ? type : 'f'), body: bytes }) as unknown as Request
const signatures: Record<string, Buffer> = {
  'application/pdf': Buffer.from('%PDF-1.7\n'), 'image/png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/jpeg': Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'video/mp4': Buffer.from('\0\0\0\x18ftypisom', 'latin1'),
}
const padded = (type: string, size: number) => Buffer.concat([signatures[type], Buffer.alloc(size - signatures[type].length)])

test('SCRUM-90: the server accepts files exactly at each limit and rejects one byte more, for every upload kind', () => {
  const cases: [FileKind, string][] = [['drawing', 'application/pdf'], ['drawing', 'image/png'], ['photo', 'image/jpeg'], ['video', 'video/mp4'], ['document', 'application/pdf']]
  for (const [kind, type] of cases) {
    const max = fileKinds[kind].max
    assert.equal(readUpload(upload(type, padded(type, max)), kind).bytes.length, max, `${kind} ${type} at limit`)
    assert.throws(() => readUpload(upload(type, padded(type, max + 1)), kind), (error: ApiError) => error.status === 400 && error.message === fileKinds[kind].message, `${kind} ${type} over limit`)
    assert.throws(() => readUpload(upload(type, Buffer.alloc(0)), kind), (error: ApiError) => error.status === 400, `${kind} empty`)
  }
})

test('SCRUM-90: unsupported types and renamed files are rejected for drawings, media and documents', () => {
  const gif = Buffer.from('GIF89a........')
  for (const kind of ['drawing', 'photo', 'video', 'document'] as FileKind[]) {
    assert.throws(() => readUpload(upload('image/gif', gif), kind), (error: ApiError) => error.status === 400, kind + ' gif')
    assert.throws(() => readUpload(upload('application/x-msdownload', Buffer.from('MZ\x90\0')), kind), (error: ApiError) => error.status === 400, kind + ' exe')
  }
  // A PNG renamed to .pdf, an MP4 sent as a photo, a PDF sent as a Word file.
  assert.throws(() => readUpload(upload('application/pdf', padded('image/png', 100)), 'drawing'), (error: ApiError) => error.status === 400)
  assert.throws(() => readUpload(upload('image/jpeg', padded('video/mp4', 100)), 'photo'), (error: ApiError) => error.status === 400)
  assert.throws(() => readUpload(upload('application/vnd.openxmlformats-officedocument.wordprocessingml.document', padded('application/pdf', 100)), 'document'), (error: ApiError) => error.status === 400)
})

test('SCRUM-90: request bodies over the route limit are refused before reaching storage (HTTP 413)', async () => {
  const f = await harness()
  try {
    const before = f.store.objects.size
    const send = (path: string, type: string, size: number) => f.raw(path, { method: 'POST',
      headers: { authorization: 'Bearer manager', 'content-type': type, 'x-file-name': 'big' }, body: new Uint8Array(padded(type, size)) })
    assert.equal((await send('/api/tickets/' + ids.ticket + '/media', 'video/mp4', 100 * 1024 * 1024 + 1)).status, 413)
    assert.equal((await send(`/api/projects/${ids.project}/documents`, 'application/pdf', 50 * 1024 * 1024 + 1)).status, 413)
    assert.equal((await send('/api/drawings?sheetId=' + ids.drawing, 'application/pdf', 50 * 1024 * 1024 + 1)).status, 413)
    assert.equal(f.store.objects.size, before)
  } finally { await f.close() }
})
