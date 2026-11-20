import express, { type Request, type Response, type NextFunction } from 'express'
import cors from 'cors'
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

export interface AppOptions { origin?: string; secureCookies?: boolean; sessions?: Sessions; now?: () => number }

export function createApp(gateway: Gateway, options: AppOptions = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', process.env.TRUST_PROXY === 'true')
  const origin = options.origin || process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5173'
  const http = new Http(gateway, options.sessions || new Sessions(), origin, options.secureCookies ?? process.env.NODE_ENV === 'production', options.now || Date.now)
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); next() })
  app.use(cors({ origin, credentials: true }))
  app.use(express.json({ limit: '32kb' }))
  app.get('/health', (_req, res) => { res.json({ status: 'ok', service: 'sitesync-backend' }) })
  const api = express.Router()
  for (const register of [accountRoutes, ticketRoutes, adminRoutes, sheetRoutes, markupRoutes, mediaRoutes, documentRoutes, reportRoutes]) register(api, http)
  app.use('/api', api)
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'API route not found' }) })
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const parserError = error as { type?: string } | null
    if (parserError?.type === 'entity.parse.failed') { res.status(400).json({ error: 'Invalid JSON' }); return }
    if (parserError?.type === 'entity.too.large') { res.status(413).json({ error: 'The file or request is too large.' }); return }
    if (!(error instanceof ApiError) && process.env.NODE_ENV !== 'test') console.error(error)
    res.status(error instanceof ApiError ? error.status : 503).json({ error: error instanceof ApiError ? error.message : 'SiteSync service is unavailable' })
  })
  return app
}
