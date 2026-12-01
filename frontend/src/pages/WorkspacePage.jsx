import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Document, Page, pdfjs } from 'react-pdf'
import { ArrowDownToLine, ChevronLeft, ChevronRight, Eye, EyeOff, MapPin, Minus, Move, Pencil, Plus, Redo2, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react'
import { api, saveBlob } from '../api.js'
import { useAuth } from '../auth.jsx'
import { useCrumbs } from '../layout/AppLayout.jsx'
import DrawingSurface from '../DrawingSurface.jsx'
import TicketDialog from '../TicketDialog.jsx'
import { defaultLayer, layersOf, toApiPoints, validLayerName, visibleMarkups } from '../markup.js'
import { managerRoles } from '../routing.js'
import { sheetLabel } from '../sheets.js'
import { exportPlanData, readTickets } from '../ticketsClient.js'
import { isOverdue } from '../ticketPermissions.js'
import { Empty, ErrorState, formatDateTime, Loading, Notice, OverdueBadge, StatusBadge, useConfirm, useResource } from '../ui.jsx'
import { useProject } from './SheetsPage.jsx'

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

// S1 Drawing Workspace for one sheet: the selected revision loaded from Storage,
// saved markups with layers, and ticket pins.
export default function WorkspacePage() {
  const { id: projectId, sheetId } = useParams()
  const [search, setSearch] = useSearchParams()
  const { me } = useAuth()
  const project = useProject(projectId)
  const sheet = useResource(async () => (await api('/sheets/' + sheetId)).sheet, [sheetId])
  const revisions = sheet.data?.revisions || []
  const revisionId = revisions.some(item => item.id === search.get('rev')) ? search.get('rev') : revisions[0]?.id
  const revision = revisions.find(item => item.id === revisionId)
  const latest = revision && revision.id === revisions[0]?.id
  useCrumbs([{ label: 'Projects', to: '/projects' }, { label: project.data?.name || 'Project', to: `/projects/${projectId}/sheets` },
    { label: 'Sheets', to: `/projects/${projectId}/sheets` }, { label: sheet.data ? sheet.data.sheetNumber || sheet.data.title : 'Sheet' }])

  if (sheet.loading && !sheet.data) return <Loading label="Opening sheet…" />
  if (sheet.error) return <ErrorState error={sheet.error} onRetry={sheet.reload} />
  if (!revision) return <Empty title="This sheet has no drawing yet">A Project Manager or Admin uploads the first revision from the <Link to={`/projects/${projectId}/sheets`}>Sheets</Link> page.</Empty>
  return <Workspace key={revision.id} me={me} project={project.data} sheet={sheet.data} revision={revision} revisions={revisions} latest={latest}
    onRevision={next => setSearch(next === revisions[0]?.id ? {} : { rev: next })} />
}

function Workspace({ me, project, sheet, revision, revisions, latest, onRevision }) {
  const file = useResource(async () => api('/revisions/' + revision.id + '/file'), [revision.id])
  const tickets = useResource(async () => readTickets((await api('/revisions/' + revision.id + '/tickets')).tickets), [revision.id])
  const markups = useResource(async () => (await api('/revisions/' + revision.id + '/markups')).markups, [revision.id])
  const manager = managerRoles.includes(me?.role)
  const writable = latest && project && !project.archived
  const canPlace = manager && writable
  const [tool, setTool] = useState('pan')
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(revision.pageCount)
  const [ratio, setRatio] = useState(1600 / 1100)
  const [ready, setReady] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [stage, setStage] = useState({ width: 936, height: 600 })
  const [viewError, setViewError] = useState('')
  const [notice, setNotice] = useState({ kind: 'status', text: '' })
  const [selectedId, setSelectedId] = useState(null)
  const [pending, setPending] = useState(null)
  const [layer, setLayer] = useState(defaultLayer)
  const [newLayer, setNewLayer] = useState('')
  const [hidden, setHidden] = useState(() => new Set())
  const [history, setHistory] = useState({ undo: [], redo: [] })
  const [saving, setSaving] = useState(false)
  const [dialog, confirm] = useConfirm()
  const viewer = useRef(null)
  const dragStart = useRef(null)
  const isPdf = revision.mimeType === 'application/pdf'
  const fitWidth = Math.max(1, Math.min(1300, stage.width - 64, (stage.height - 64) * ratio))
  const allMarkups = markups.data || []
  const pageMarkups = visibleMarkups(allMarkups, page, hidden)
  const mine = allMarkups.filter(item => item.page === page && item.authorId === me?.id)
  const pageTickets = (tickets.data || []).filter(ticket => ticket.page === page)
  const selected = pageTickets.find(ticket => ticket.id === selectedId)
  const layers = useMemo(() => [...new Set([...layersOf(allMarkups), layer])], [allMarkups, layer])

  useEffect(() => {
    if (!viewer.current) return undefined
    const observer = new ResizeObserver(([entry]) => setStage({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(viewer.current)
    return () => observer.disconnect()
  }, [])

  function fail(failure) { setNotice({ kind: 'error', text: failure.message || String(failure) }) }
  async function postMarkup(input) { return (await api('/revisions/' + revision.id + '/markups', { method: 'POST', body: input })).markup }
  async function removeMarkup(markup) { await api('/markups/' + markup.id, { method: 'DELETE' }) }
  const setMarkups = update => markups.setData(current => update(current || []))

  async function addStroke(stroke) {
    if (!writable || saving) return
    const points = toApiPoints(stroke.points)
    if (!points.length) return
    setSaving(true)
    try {
      const markup = await postMarkup({ page, layer, points })
      setMarkups(list => [...list, markup])
      setHistory(current => ({ undo: [...current.undo, { kind: 'add', markups: [markup] }], redo: [] }))
    } catch (failure) { fail(failure) } finally { setSaving(false) }
  }

  // Undo/redo replays saved changes: undoing an add deletes it; undoing a clear re-creates.
  async function apply(entry, direction) {
    const removing = (entry.kind === 'add') === (direction === 'undo')
    if (removing) {
      for (const markup of entry.markups) await removeMarkup(markup)
      const ids = new Set(entry.markups.map(markup => markup.id))
      setMarkups(list => list.filter(item => !ids.has(item.id)))
      return entry
    }
    const recreated = []
    for (const markup of entry.markups) recreated.push(await postMarkup({ page: markup.page, layer: markup.layer, points: markup.points }))
    setMarkups(list => [...list, ...recreated])
    return { ...entry, markups: recreated }
  }
  async function step(direction) {
    const stack = direction === 'undo' ? history.undo : history.redo
    if (!stack.length || saving || !writable) return
    setSaving(true)
    try {
      const entry = await apply(stack.at(-1), direction)
      setHistory(current => direction === 'undo'
        ? { undo: current.undo.slice(0, -1), redo: [...current.redo, entry] }
        : { undo: [...current.undo, entry], redo: current.redo.slice(0, -1) })
    } catch (failure) { fail(failure) } finally { setSaving(false) }
  }
  async function clearMine() {
    if (!mine.length || saving || !writable) return
    if (!await confirm({ title: 'Clear your markups on this page?', message: `This removes your ${mine.length} ${mine.length === 1 ? 'markup' : 'markups'} on page ${page}. You can undo it.`, action: 'Clear', danger: true })) return
    setSaving(true)
    try {
      const entry = await apply({ kind: 'clear', markups: mine }, 'redo')
      setHistory(current => ({ undo: [...current.undo, entry], redo: [] }))
    } catch (failure) { fail(failure) } finally { setSaving(false) }
  }

  async function createTicket(details) {
    if (!pending || !canPlace) return false
    try {
      const { ticket } = await api('/tickets', { method: 'POST', body: { revision_id: revision.id, page_no: page, x_norm: Number(pending.x.toFixed(6)), y_norm: Number(pending.y.toFixed(6)),
        title: details.title, description: details.description, ...(details.assigneeId ? { assignee_id: details.assigneeId } : {}), ...(details.dueDate ? { due_date: details.dueDate } : {}) } })
      tickets.setData(current => [...(current || []), ...readTickets([ticket]).map(item => ({ ...item, number: (current?.length || 0) + 1 }))])
      setSelectedId(ticket.id); setPending(null); setTool('pan')
      setNotice({ kind: 'status', text: `Ticket “${ticket.title}” placed on page ${page}.` })
      return true
    } catch (failure) { fail(failure); return false }
  }

  function changePage(next) {
    if (!Number.isInteger(next) || next < 1 || next > pageCount || next === page) return
    if (isPdf) setReady(false)
    setPage(next); setPan({ x: 0, y: 0 }); setSelectedId(null); setPending(null); setViewError('')
  }
  const zoomBy = amount => setZoom(value => Math.min(3, Math.max(0.5, Math.round((value + amount) * 100) / 100)))
  const resetView = () => { setZoom(1); setPan({ x: 0, y: 0 }) }
  function startPan(event) {
    if (event.button !== 0 || tool !== 'pan') return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStart.current = { x: event.clientX - pan.x, y: event.clientY - pan.y }; setDragging(true)
  }
  const movePan = event => { if (dragStart.current) setPan({ x: event.clientX - dragStart.current.x, y: event.clientY - dragStart.current.y }) }
  const endPan = () => { dragStart.current = null; setDragging(false) }
  function keyboard(event) {
    if (event.target !== event.currentTarget) return
    const key = event.key.toLowerCase()
    if ((event.ctrlKey || event.metaKey) && key === 'z') { event.preventDefault(); void step(event.shiftKey ? 'redo' : 'undo') }
    else if ((event.ctrlKey || event.metaKey) && key === 'y') { event.preventDefault(); void step('redo') }
    else if (key === '+' || key === '=') zoomBy(0.1)
    else if (key === '-') zoomBy(-0.1)
    else if (key === 'pageDown'.toLowerCase()) changePage(page + 1)
    else if (key === 'pageUp'.toLowerCase()) changePage(page - 1)
  }
  async function download() {
    try { const data = await api('/revisions/' + revision.id + '/file?download=1'); window.location.assign(data.url) } catch (failure) { fail(failure) }
  }
  function savePlanData() {
    const data = exportPlanData({ drawingName: sheetLabel(sheet), revisionId: revision.id, pageCount, tickets: tickets.data || [], markups: allMarkups })
    saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `${sheetLabel(sheet).replace(/[^\w .-]/g, '_')} rev ${revision.revisionNo} plan data.json`)
    setNotice({ kind: 'status', text: 'Plan data saved.' })
  }
  function selectTool(next) { if ((next === 'ticket' && !canPlace) || (next === 'markup' && !writable)) return; endPan(); setTool(next) }
  const toggleLayer = name => setHidden(current => { const next = new Set(current); if (next.has(name)) next.delete(name); else next.add(name); return next })
  const readOnlyReason = project?.archived ? 'This project is archived; drawings are read-only.' : !latest ? `You are viewing revision ${revision.revisionNo}. Markups and tickets can only be added to the latest revision.` : ''

  return <>
    {dialog}
    <div className="sheet-heading">
      <div><div className="eyebrow">{sheet.discipline.toUpperCase()} <span>•</span> {latest ? 'CURRENT REVISION' : 'EARLIER REVISION'}</div>
        <h1>{sheetLabel(sheet)}</h1><p>Revision {revision.revisionNo} · uploaded {formatDateTime(revision.createdAt)} · {pageCount} {pageCount === 1 ? 'page' : 'pages'}</p></div>
      <div className="heading-actions">
        <label className="revision-select"><span>Revision</span>
          <select value={revision.id} onChange={event => onRevision(event.target.value)} aria-label="Drawing revision">
            {revisions.map(item => <option key={item.id} value={item.id}>Rev {item.revisionNo}{item.id === revisions[0].id ? ' (latest)' : ''} · {formatDateTime(item.createdAt)}</option>)}
          </select></label>
        <button className="button secondary" onClick={savePlanData}><Save size={16} aria-hidden="true" />Save plan data</button>
        <button className="button secondary" onClick={download}><ArrowDownToLine size={16} aria-hidden="true" />Download</button>
      </div>
    </div>
    {readOnlyReason && <p className="readonly-note" role="status">{readOnlyReason}</p>}
    <Notice kind={notice.kind}>{notice.text}</Notice>
    <section className="layer-bar" aria-label="Markup layers">
      <div className="field inline"><label htmlFor="draw-layer">Draw on layer</label>
        <select id="draw-layer" value={layer} onChange={event => setLayer(event.target.value)} disabled={!writable}>{layers.map(name => <option key={name}>{name}</option>)}</select></div>
      {writable && <form className="field inline" onSubmit={event => { event.preventDefault(); if (validLayerName(newLayer)) { setLayer(newLayer.trim()); setNewLayer('') } }}>
        <label htmlFor="new-layer">New layer</label>
        <input id="new-layer" maxLength={60} value={newLayer} onChange={event => setNewLayer(event.target.value)} placeholder="Layer name" />
        <button className="button secondary" disabled={!validLayerName(newLayer)}>Use layer</button></form>}
      <div className="layer-toggles" role="group" aria-label="Show or hide layers">
        {layersOf(allMarkups).filter(name => allMarkups.some(item => item.layer === name)).map(name => <button key={name} className="chip" aria-pressed={!hidden.has(name)} onClick={() => toggleLayer(name)}>
          {hidden.has(name) ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}{name}</button>)}
        {!allMarkups.length && <span className="muted">No markups on this revision yet.</span>}
      </div>
    </section>
    <div className="viewer-card">
      <div className="viewer-toolbar"><div className="toolbar-left">
        <div className="drawing-tools" role="group" aria-label="Drawing tools">
          <button className={`tool-button ${tool === 'pan' ? 'active-tool' : ''}`} aria-label="Pan drawing" title="Pan drawing" aria-pressed={tool === 'pan'} onClick={() => selectTool('pan')}><Move size={16} /></button>
          <button className={`tool-button ${tool === 'markup' ? 'active-tool' : ''}`} aria-label="Freehand markup" title={writable ? 'Freehand markup' : readOnlyReason} disabled={!ready || !writable} aria-pressed={tool === 'markup'} onClick={() => selectTool('markup')}><Pencil size={16} /></button>
          <button className={`tool-button ${tool === 'ticket' ? 'active-tool' : ''}`} aria-label="Place ticket" title={canPlace ? 'Place ticket' : manager ? readOnlyReason : 'Project Managers and Admins create tickets'} disabled={!ready || !canPlace} aria-pressed={tool === 'ticket'} onClick={() => selectTool('ticket')}><MapPin size={16} /></button>
          <span className="toolbar-separator" />
          <button className="tool-button" aria-label="Undo markup" title="Undo your last markup change" disabled={!history.undo.length || saving} onClick={() => step('undo')}><Undo2 size={16} /></button>
          <button className="tool-button" aria-label="Redo markup" title="Redo" disabled={!history.redo.length || saving} onClick={() => step('redo')}><Redo2 size={16} /></button>
          <button className="tool-button" aria-label="Clear my markups on this page" title="Clear your markups on this page (can be undone)" disabled={!mine.length || saving || !writable} onClick={clearMine}><Trash2 size={16} /></button>
        </div></div>
        <div className="toolbar-right">
          <button className="zoom-button" onClick={() => zoomBy(-0.1)} disabled={zoom <= 0.5} aria-label="Zoom out"><Minus size={16} /></button>
          <button className="zoom-value" onClick={resetView} aria-label="Reset zoom and pan">{Math.round(zoom * 100)}%</button>
          <button className="zoom-button" onClick={() => zoomBy(0.1)} disabled={zoom >= 3} aria-label="Zoom in"><Plus size={16} /></button>
          <span className="toolbar-separator" /><button className="tool-button" onClick={resetView} aria-label="Fit drawing" title="Fit drawing"><RotateCcw size={16} /></button>
        </div>
      </div>
      <div className="drawing-stage" ref={viewer} tabIndex={0} aria-label="Drawing viewer. Use plus and minus to zoom, Page Up and Page Down to change pages." onKeyDown={keyboard}
        onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} onLostPointerCapture={endPan}
        style={{ cursor: tool !== 'pan' ? 'crosshair' : dragging ? 'grabbing' : 'grab' }}>
        {(viewError || file.error) && <div className="error-banner" role="alert">{viewError || file.error.message}</div>}
        {file.loading && !file.data && <div className="loading" role="status">Loading drawing…</div>}
        {file.data && <DrawingSurface resetKey={`${page}-${tool}`} ready={ready} tickets={pageTickets} selectedTicketId={selectedId}
          onPlaceTicket={point => { if (canPlace) setPending(point) }} onSelectTicket={setSelectedId} width={fitWidth} ratio={ratio} zoom={zoom} pan={pan} tool={tool}
          marks={pageMarkups} onStroke={addStroke}>
          {isPdf ? <Document file={file.data.url} onLoadSuccess={({ numPages }) => setPageCount(numPages)} onLoadError={() => setViewError('This drawing could not be opened. Reload the page to get a fresh link.')}
            loading={<div className="loading" role="status">Opening drawing…</div>} error={<div className="loading">The drawing could not be displayed.</div>}>
            <Page pageNumber={page} width={fitWidth} renderTextLayer={false} renderAnnotationLayer={false} loading={<div className="loading" role="status">Rendering page…</div>}
              onLoadSuccess={loaded => { const viewport = loaded.getViewport({ scale: 1 }); setRatio(viewport.width / viewport.height) }}
              onRenderSuccess={() => setReady(true)} onRenderError={() => setViewError('This page could not be rendered.')} />
          </Document> : <img className="image-drawing" src={file.data.url} alt={sheetLabel(sheet)} draggable="false"
            onLoad={event => { setRatio(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight); setReady(true) }} onError={() => setViewError('This image could not be opened.')} />}
        </DrawingSurface>}
      </div>
      <div className="viewer-footer">
        <div className="page-control"><button className="page-arrow" aria-label="Previous page" disabled={page <= 1} onClick={() => changePage(page - 1)}><ChevronLeft size={16} /></button>
          <span>Page</span><input aria-label="Page number" inputMode="numeric" value={page} onChange={event => changePage(Number(event.target.value))} /><span>of {pageCount}</span>
          <button className="page-arrow" aria-label="Next page" disabled={page >= pageCount} onClick={() => changePage(page + 1)}><ChevronRight size={16} /></button></div>
        <div className="footer-status" aria-live="polite"><span className="green-dot" /> {tool === 'markup' ? `Freehand markup · layer “${layer}”` : tool === 'ticket' ? 'Place ticket' : 'Pan'}
          · {pageMarkups.length} {pageMarkups.length === 1 ? 'markup' : 'markups'} · {tickets.loading && !tickets.data ? 'loading tickets' : `${pageTickets.length} ${pageTickets.length === 1 ? 'ticket' : 'tickets'}`}
          {saving && ' · saving…'}<span className="footer-divider" /> {Math.round(zoom * 100)}% zoom</div>
      </div>
    </div>
    {tickets.error && <ErrorState error={tickets.error} onRetry={tickets.reload} />}
    {markups.error && <ErrorState error={markups.error} onRetry={markups.reload} />}
    {tool === 'ticket' && <div className="ticket-placement-hint">Click a location on the drawing to place a ticket. <button className="button secondary" disabled={!ready} onClick={() => setPending({ x: 0.5, y: 0.5 })}>Place at center</button></div>}
    {selected && <aside className="ticket-details" aria-label="Selected ticket">
      <div className="ticket-details-heading"><strong>Ticket {selected.number} · Page {selected.page}</strong>
        <button className="button secondary" onClick={() => setSelectedId(null)}>Close ticket details</button></div>
      <h2>{selected.title}</h2>{selected.description && <p>{selected.description}</p>}
      <p className="badge-row"><StatusBadge status={selected.status} />{isOverdue({ status: selected.status, due_date: selected.dueDate }, project?.timezone) && <OverdueBadge />}
        <span className="muted">{selected.assigneeLabel ? 'Assigned to ' + selected.assigneeLabel : 'Unassigned'}{selected.dueDate ? ' · due ' + selected.dueDate : ''}</span></p>
      <Link className="button primary inline-button" to={`/projects/${project?.id || sheet.projectId}/tickets/${selected.id}`}>Open ticket details</Link>
    </aside>}
    {pending && canPlace && <TicketDialog projectId={sheet.projectId} page={page} onCreate={createTicket} onCancel={() => setPending(null)} />}
  </>
}
