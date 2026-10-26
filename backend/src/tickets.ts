
import { Router } from 'express'
import { createClient } from '@supabase/supabase-js'

export const ticketsRouter = Router()

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

ticketsRouter.post('/', async (req, res) => {
  const {
    revision_id,
    page_no,
    x_norm,
    y_norm,
    title,
    description
  } = req.body ?? {}

  // Validate the information before trying to save it.
  const valid =
    typeof revision_id === 'string' &&
    uuidPattern.test(revision_id) &&
    Number.isInteger(page_no) && page_no >= 1 &&
    typeof x_norm === 'number' && x_norm >= 0 && x_norm <= 1 &&
    typeof y_norm === 'number' && y_norm >= 0 && y_norm <= 1 &&
    typeof title === 'string' &&
    title.trim().length > 0 && title.length <= 120 &&
    typeof description === 'string' &&
    description.trim().length > 0 && description.length <= 4000

  if (!valid) {
    res.status(400).json({ error: 'Invalid ticket information' })
    return
  }

  // Only a signed-in user can save a ticket.
  const token = req.header('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]

  if (!token) {
    res.status(401).json({ error: 'Authentication required' })
    return
  }

  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY

  if (!url || !key) {
    res.status(503).json({ error: 'Database not configured' })
    return
  }

  try {
    // Use the user's token so Supabase enforces RLS.
    const supabase = createClient(url, key, {
      global: {
        headers: { Authorization: `Bearer ${token}` }
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    })

    const { data: authData, error: authError } =
      await supabase.auth.getUser(token)

    if (authError || !authData.user) {
      res.status(401).json({ error: 'Invalid session' })
      return
    }

    const { data, error } = await supabase
      .from('tickets')
      .insert({
        revision_id,
        page_no,
        x_norm,
        y_norm,
        title: title.trim(),
        description: description.trim(),
        creator_id: authData.user.id
      })
      .select()
      .single()

    if (error) {
      console.error('Ticket save failed:', error.message)
      res.status(error.code === '42501' ? 403 : 500)
        .json({ error: 'Could not save ticket' })
      return
    }

    res.status(201).json({ ticket: data })
  } catch (error) {
    console.error('Unexpected ticket save error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})
