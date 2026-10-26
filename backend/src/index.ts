import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import { ticketsRouter } from './tickets.js'

const app = express()
const port = Number(process.env.PORT ?? 3001)

app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173' }))
app.use(express.json({ limit: '1mb' }))

app.use('/api/tickets', ticketsRouter)

// This endpoint confirms that the backend is running. It does not access data.
app.get('/health', (_request, response) => {
  response.json({ status: 'ok', service: 'sitesync-backend' })
})

app.listen(port, () => {
  console.log(`SiteSync backend listening on http://localhost:${port}`)
})
