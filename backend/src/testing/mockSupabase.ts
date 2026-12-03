// A local HTTP server that stands in for Supabase (Auth, PostgREST, Storage)
// in gateway tests. Handlers receive the parsed request and return a reply.
import { createServer, type IncomingMessage } from 'node:http'
import assert from 'node:assert/strict'

export interface MockCall { method: string; path: string; query: URLSearchParams; authorization?: string; body: unknown; raw: Buffer; headers: IncomingMessage['headers'] }
export interface MockReply { status?: number; body?: unknown; headers?: Record<string, string> }
export type MockHandler = (call: MockCall) => MockReply | undefined

export async function mockSupabase(handler: MockHandler) {
  const calls: MockCall[] = []
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(Buffer.from(chunk))
    const raw = Buffer.concat(chunks)
    let body: unknown = {}
    if (raw.length && String(req.headers['content-type'] || '').includes('json')) body = JSON.parse(raw.toString())
    const call: MockCall = { method: req.method || 'GET', path: url.pathname, query: url.searchParams, authorization: req.headers.authorization, body, raw, headers: req.headers }
    calls.push(call)
    const reply = handler(call) || { status: 404, body: { message: 'not mocked: ' + call.method + ' ' + call.path } }
    res.statusCode = reply.status || 200
    for (const [key, value] of Object.entries(reply.headers || { 'Content-Type': 'application/json' })) res.setHeader(key, value)
    res.end(Buffer.isBuffer(reply.body) ? reply.body : JSON.stringify(reply.body ?? {}))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address(); assert.ok(address && typeof address !== 'string')
  const previous = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY, ready: process.env.TICKET_AUTHORIZATION_READY }
  process.env.SUPABASE_URL = 'http://127.0.0.1:' + address.port
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fixture_only'
  process.env.TICKET_AUTHORIZATION_READY = 'true'
  return {
    calls,
    async close() {
      for (const [key, value] of Object.entries({ SUPABASE_URL: previous.url, SUPABASE_PUBLISHABLE_KEY: previous.key, TICKET_AUTHORIZATION_READY: previous.ready })) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value
      }
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    },
  }
}

// PostgREST returns an object for .single()/.maybeSingle() (Accept: vnd.pgrst.object) and arrays otherwise.
export function rows(call: MockCall, data: unknown[]): MockReply {
  const single = String(call.headers.accept || '').includes('vnd.pgrst.object')
  if (single && data.length === 0 && call.method === 'GET') return { status: 406, body: { code: 'PGRST116', message: 'no rows' } }
  return { body: single ? data[0] ?? null : data }
}
