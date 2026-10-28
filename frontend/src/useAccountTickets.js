import { useRef, useState } from 'react'
import { readSession, readTicket, readTickets, readComment, requestContext, ticketRequest } from './ticketApi.js'

export default function useAccountTickets() {
  const [mode, setModeState] = useState('preview')
  const [user, setUser] = useState(null)
  const [revisions, setRevisions] = useState([])
  const [revisionId, setRevisionId] = useState('')
  const [role, setRole] = useState(null)
  const [items, setItems] = useState([])
  const [members, setMembers] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const authJob = useRef(null)
  const authContext = useRef(requestContext())
  const context = useRef(requestContext())
  const job = useRef(null)

  function resetDrawing() {
    context.current.invalidate(); job.current = null
    setBusy(false); setLoading(false); setItems([]); setMembers([]); setRole(null); setRevisionId(''); setError('')
  }
  function report(failure) {
    setError(failure.message || 'Account service is unavailable')
    if (failure.status === 401 || failure.status === 403) {
      resetDrawing()
      setError(failure.message)
      setRevisions([])
      if (failure.status === 401) setUser(null)
    }
  }
  async function refreshSession() {
    resetDrawing(); setLoading(true)
    authContext.current.invalidate()
    const version = authContext.current.capture()
    try {
      const session = readSession(await ticketRequest('/session'))
      if (!authContext.current.current(version)) return
      setUser(session.user); setRevisions(session.revisions)
    } catch (failure) {
      if (!authContext.current.current(version)) return
      setUser(null); setRevisions([]); report(failure)
    } finally { if (authContext.current.current(version)) setLoading(false) }
  }
  function setMode(nextMode) {
    if (authJob.current || !['account', 'preview'].includes(nextMode)) return
    authContext.current.invalidate()
    resetDrawing(); setModeState(nextMode)
    if (nextMode === 'account') void refreshSession()
  }
  async function signIn(email, password) {
    if (authJob.current) return false
    const token = Symbol(); authJob.current = token; setAuthBusy(true); setError('')
    authContext.current.invalidate()
    const version = authContext.current.capture()
    try {
      await ticketRequest('/session', { method: 'POST', body: { email, password } })
      if (!authContext.current.current(version)) return false
      const session = readSession(await ticketRequest('/session'))
      if (!authContext.current.current(version)) return false
      setUser(session.user); setRevisions(session.revisions); return true
    } catch (failure) { if (authContext.current.current(version)) report(failure); return false }
    finally { if (authJob.current === token) { authJob.current = null; setAuthBusy(false) } }
  }
  async function signOut() {
    if (job.current || authJob.current) return
    const token = Symbol(); authJob.current = token; setAuthBusy(true)
    authContext.current.invalidate()
    const version = authContext.current.capture()
    resetDrawing(); setUser(null); setRevisions([])
    try { await ticketRequest('/session', { method: 'DELETE' }) }
    catch {
      if (authContext.current.current(version)) setError('Account access is disabled here, but server sign-out could not be confirmed. Try again when connected.')
    } finally { if (authJob.current === token) { authJob.current = null; setAuthBusy(false) } }
  }
  async function selectRevision(id) {
    resetDrawing()
    if (!revisions.some(item => item.id === id)) return
    setRevisionId(id); setLoading(true)
    const version = context.current.capture()
    try {
      const result = readTickets(await ticketRequest('/revisions/' + encodeURIComponent(id) + '/tickets'), id)
      if (!context.current.current(version)) return
      setItems(result.items); setRole(result.role)
    } catch (failure) { if (context.current.current(version)) report(failure) }
    finally { if (context.current.current(version)) setLoading(false) }
  }
  async function mutate(operation) {
    if (job.current || authJob.current || loading || !revisionId || !role || !user) return null
    const token = Symbol(); job.current = token; setBusy(true); setError('')
    const version = context.current.capture()
    try {
      const result = await operation()
      return context.current.current(version) ? result : null
    } catch (failure) { if (context.current.current(version)) report(failure); return null }
    finally { if (job.current === token) { job.current = null; setBusy(false) } }
  }
  async function create(details, position, page) {
    const version = context.current.capture()
    const ticket = await mutate(async () => {
      const data = await ticketRequest('/tickets', { method: 'POST', body: {
        revision_id: revisionId, page_no: page, x_norm: position.x, y_norm: position.y, ...details,
      } })
      const ticket = readTicket(data.ticket, revisionId, items.length + 1)
      if (items.some(item => item.id === ticket.id)) throw new Error('Unexpected duplicate ticket response')
      return ticket
    })
    if (!ticket || !context.current.current(version)) return null
    setItems(previous => [...previous, ticket])
    return ticket
  }
  async function action(change) {
    const existing = items.find(item => item.id === change.id)
    if (!existing) return false
    const version = context.current.capture()
    const result = await mutate(async () => {
      if (change.type === 'comment') {
        const data = await ticketRequest('/tickets/' + encodeURIComponent(existing.id) + '/comments', { method: 'POST', body: { text: change.text } })
        return { ...existing, comments: [...existing.comments, readComment(data.comment)] }
      }
      const body = change.type === 'edit' ? { title: change.title, description: change.description } : change.type === 'status' ? { status: change.status } : null
      if (!body) throw new Error('Unsupported ticket action')
      const data = await ticketRequest('/tickets/' + encodeURIComponent(existing.id), { method: 'PATCH', body })
      const updated = readTicket(data.ticket, revisionId, existing.number)
      if (updated.id !== existing.id) throw new Error('Unexpected ticket update response')
      return updated
    })
    if (!result || !context.current.current(version)) return false
    setItems(previous => previous.map(item => item.id === result.id ? result : item))
    return true
  }
  async function loadMembers() {
    const result = await mutate(async () => ticketRequest('/revisions/' + encodeURIComponent(revisionId) + '/members'))
    if (!result || !Array.isArray(result.members)) return false
    const valid = result.members.every(member => member && typeof member.id === 'string' && typeof member.label === 'string' && typeof member.role === 'string')
    if (!valid) { setError('Invalid plan member response'); return false }
    setMembers(result.members); return true
  }
  async function removeMember(id) {
    const result = await mutate(async () => ticketRequest('/revisions/' + encodeURIComponent(revisionId) + '/members/' + encodeURIComponent(id), { method: 'DELETE' }))
    if (!result?.removed) return false
    setMembers(previous => previous.filter(member => member.id !== id)); return true
  }
  return { mode, setMode, user, revisions, revisionId, role, items, members, error, busy, authBusy, loading, resetDrawing, refreshSession, signIn, signOut, selectRevision, create, action, loadMembers, removeMember }
}
