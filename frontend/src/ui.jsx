import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react'
import { statusLabels } from './validation.js'

export function PageHeader({ eyebrow, title, description, actions }) {
  return <div className="sheet-heading page-header">
    <div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>
    {actions && <div className="heading-actions">{actions}</div>}
  </div>
}

export function Loading({ label = 'Loading…' }) {
  return <div className="state-view" role="status"><Loader2 className="spin" size={20} aria-hidden="true" /><span>{label}</span></div>
}

export function Empty({ title, children }) {
  return <div className="state-view empty"><Inbox size={22} aria-hidden="true" /><strong>{title}</strong>{children && <span>{children}</span>}</div>
}

export function ErrorState({ error, onRetry }) {
  return <div className="state-view error" role="alert"><AlertTriangle size={22} aria-hidden="true" /><strong>Something went wrong</strong>
    <span>{error?.message || String(error || 'The request failed.')}</span>
    {onRetry && <button className="button secondary" onClick={onRetry}>Try again</button>}
  </div>
}

// Renders loading / error / empty / content for a useResource() result.
export function Resource({ state, isEmpty = data => Array.isArray(data) && !data.length, empty, children }) {
  if (state.loading && state.data === undefined) return <Loading />
  if (state.error && state.data === undefined) return <ErrorState error={state.error} onRetry={state.reload} />
  if (isEmpty(state.data)) return empty
  return children(state.data)
}

export function useResource(loader, deps) {
  const [state, setState] = useState({ data: undefined, error: null, loading: true })
  const generation = useRef(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(loader, deps)
  const reload = useCallback(async () => {
    const mine = ++generation.current
    setState(current => ({ ...current, loading: true, error: null }))
    try {
      const data = await load()
      if (mine === generation.current) setState({ data, error: null, loading: false })
    } catch (error) { if (mine === generation.current) setState(current => ({ ...current, error, loading: false })) }
  }, [load])
  useEffect(() => { void reload() }, [reload])
  return { ...state, reload, setData: data => setState(current => ({ ...current, data: typeof data === 'function' ? data(current.data) : data })) }
}

export function Field({ id, label, error, hint, children }) {
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    {children}
    {hint && !error && <span className="form-hint" id={id + '-hint'}>{hint}</span>}
    {error && <span className="field-error" id={id + '-error'} role="alert">{error}</span>}
  </div>
}

// Props for an input inside <Field>: links the error text for screen readers.
export function fieldProps(id, error) {
  return { id, 'aria-invalid': Boolean(error), 'aria-describedby': error ? id + '-error' : undefined }
}

export function StatusBadge({ status }) {
  return <span className={'status-badge status-' + status}>{statusLabels[status] || status}</span>
}

export function OverdueBadge() { return <span className="status-badge overdue">Overdue</span> }

export function Notice({ kind = 'status', children }) {
  if (!children) return null
  return <p className={kind === 'error' ? 'connection-error notice' : 'notice'} role={kind === 'error' ? 'alert' : 'status'}>{children}</p>
}

// Accessible confirmation dialog: const [dialog, confirm] = useConfirm();
// if (await confirm({ title, message, action: 'Remove' })) { … }  — render {dialog}.
export function useConfirm() {
  const [request, setRequest] = useState(null)
  const ref = useRef(null)
  useEffect(() => { if (request) ref.current?.showModal() }, [request])
  const ask = useCallback(options => new Promise(resolve => setRequest({ ...options, resolve })), [])
  function close(answer) { ref.current?.close(); request?.resolve(answer); setRequest(null) }
  const dialog = request && <dialog ref={ref} className="ticket-dialog confirm-dialog" aria-labelledby="confirm-title" onCancel={event => { event.preventDefault(); close(false) }}>
    <h2 id="confirm-title">{request.title}</h2>
    <p>{request.message}</p>
    <div className="ticket-dialog-actions">
      <button className="button secondary" autoFocus onClick={() => close(false)}>Cancel</button>
      <button className={'button ' + (request.danger ? 'danger' : 'primary')} onClick={() => close(true)}>{request.action || 'Confirm'}</button>
    </div>
  </dialog>
  return [dialog, ask]
}

export function Tabs({ tabs, active, onChange, label }) {
  return <div className="tabs" role="tablist" aria-label={label}>
    {tabs.map(tab => <button key={tab.key} role="tab" id={'tab-' + tab.key} aria-selected={active === tab.key} aria-controls={'panel-' + tab.key}
      tabIndex={active === tab.key ? 0 : -1} className={'tab' + (active === tab.key ? ' active' : '')} onClick={() => onChange(tab.key)}
      onKeyDown={event => {
        const index = tabs.findIndex(item => item.key === active)
        const next = event.key === 'ArrowRight' ? tabs[(index + 1) % tabs.length] : event.key === 'ArrowLeft' ? tabs[(index - 1 + tabs.length) % tabs.length] : null
        if (next) { event.preventDefault(); onChange(next.key); document.getElementById('tab-' + next.key)?.focus() }
      }}>{tab.label}{tab.count ? <span className="tab-count">{tab.count}</span> : null}</button>)}
  </div>
}

export function formatDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}
