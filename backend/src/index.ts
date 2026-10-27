import 'dotenv/config'
import { createApp } from './app.js'
import { supabaseGateway } from './gateway.js'

const port = Number(process.env.PORT ?? 3001)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
createApp(supabaseGateway).listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log('SiteSync backend is listening on port ' + port)
})
