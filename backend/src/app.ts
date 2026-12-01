import express, { type Request, type Response, type NextFunction } from 'express'
import cors from 'cors'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { ApiError, type Gateway } from './contracts.js'
import { Http } from './http.js'
import { Sessions } from './sessions.js'
import { accountRoutes } from './routes/account.js'
import { ticketRoutes } from './routes/tickets.js'
import { adminRoutes } from './routes/admin.js'
import { sheetRoutes } from './routes/sheets.js'
import { markupRoutes } from './routes/markups.js'
import { mediaRoutes } from './routes/media.js'
import { documentRoutes } from './routes/documents.js'
import { reportRoutes } from './routes/reports.js'

export interface AppOptions { origin?: string; secureCookies?: boolean; sessions?: Sessions; now?: () => number; staticDir?: string }

// Browsers send Origin without a path or trailing slash, but CLIENT_ORIGIN is
// often pasted with one ("https://app.example/"), which rejected every write.
export function normalizeOrigin(value: string) {
  const url = new URL(value.trim())
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('CLIENT_ORIGIN must be an http(s) origin')
  return url.origin
}

export function createApp(gateway: Gateway, options: AppOptions = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', process.env.TRUST_PROXY === 'true')
  const origin = normalizeOrigin(options.origin || process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5173')
  const http = new Http(gateway, options.sessions || new Sessions(), origin, options.secureCookies ?? process.env.NODE_ENV === 'production', options.now || Date.now)
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); next() })
  app.use(cors({ origin, credentials: true }))
  app.use(express.json({ limit: '32kb' }))
  app.get('/health', (_req, res) => { res.json({ status: 'ok', service: 'sitesync-backend' }) })
  const api = express.Router()
  for (const register of [accountRoutes, ticketRoutes, adminRoutes, sheetRoutes, markupRoutes, mediaRoutes, documentRoutes, reportRoutes]) register(api, http)
  app.use('/api', api)
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'API route not found' }) })
  // Production: one origin serves the built frontend and /api, so the
  // SameSite=Strict session cookie and the Origin check work without CORS.
  const staticDir = options.staticDir ?? process.env.STATIC_DIR
  if (staticDir) {
    const root = resolve(staticDir)
    const shell = join(root, 'index.html')
    if (!existsSync(shell)) throw new Error('STATIC_DIR has no index.html: ' + root)
    // Vite fingerprints /assets/*, so they can be cached for a year; the shell never is.
    app.use('/assets', express.static(join(root, 'assets'), { immutable: true, maxAge: '365d' }), (_req, res) => { res.status(404).end() })
    app.use(express.static(root, { index: false, maxAge: '1h' }))
    app.get('*', (req, res, next) => {
      if (!req.accepts('html')) { next(); return }
      res.setHeader('Cache-Control', 'no-cache'); res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'same-origin')
      res.sendFile(shell)
    })
  }
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const parserError = error as { type?: string } | null
    if (parserError?.type === 'entity.parse.failed') { res.status(400).json({ error: 'Invalid JSON' }); return }
    if (parserError?.type === 'entity.too.large') { res.status(413).json({ error: 'The file or request is too large.' }); return }
    if (!(error instanceof ApiError) && process.env.NODE_ENV !== 'test') console.error(error)
    res.status(error instanceof ApiError ? error.status : 503).json({ error: error instanceof ApiError ? error.message : 'SiteSync service is unavailable' })
  })
  return app
}
