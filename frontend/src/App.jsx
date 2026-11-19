import { useEffect, useReducer, useRef, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import DrawingSurface from './DrawingSurface.jsx'
import TicketDialog from './TicketDialog.jsx'
import TicketDetails from './TicketDetails.jsx'
import AccountConnection from './AccountConnection.jsx'
import useAccountTickets from './useAccountTickets.js'
import { canTicketAction, ticketRoles } from './ticketPermissions.js'
import { initialTickets, ticketReducer, ticketsForPage } from './tickets.js'
import { emptyHistory, loadMarkups, markupReducer, markupStorageKey, saveMarkups } from './markup.js'
import { exportPlanData } from './ticketApi.js'
import { validateDrawingFile } from './drawingUpload.js'
import {
  ArrowDownToLine, Bell, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown,
  CircleHelp, FileImage, FileText, FolderOpen, Layers3, Minus, MoreHorizontal,
  MapPin, Moon, Move, Pencil, Plus, Redo2, RotateCcw, Search, Settings2, Sun, Trash2, Undo2, Upload,
} from 'lucide-react'

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()

const demoDrawing = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1100" viewBox="0 0 1600 1100">
<rect width="1600" height="1100" fill="#fff"/><g fill="none" stroke="#334155" stroke-width="3">
<path d="M140 150H1050V875H140z M1050 150h390v725h-390 M140 420h910 M550 150v270 M740 420v455 M140 650h600 M740 650h310"/>
<path d="M190 195h300v170H190z M610 195h390v170H610z M1090 195h310v250h-310z M1090 490h310v335h-310z M190 465h500v150H190z M190 700h500v125H190z"/>
<path d="M215 220h250M215 250h180M630 225h350M630 255h260M1120 220h250M1120 250h200M1120 520h250M1120 550h200" stroke="#94a3b8" stroke-width="2"/>
<path d="M100 150v725m-12 0h24m-24-725h24 M140 910h910m0-12v24m-910-24v24" stroke="#2563eb" stroke-width="2"/>
</g><g fill="#334155" font-family="Arial,sans-serif"><text x="140" y="95" font-size="28" font-weight="bold">LEVEL 01 — FLOOR PLAN</text><text x="142" y="930" font-size="18">A-101  ·  1/8" = 1'-0"</text><text x="1110" y="920" font-size="18">NORTH</text></g><path d="M1185 880v-65m0 0-14 20m14-20 14 20" stroke="#2563eb" stroke-width="4"/></svg>`

function App() {
  const [theme, setTheme] = useState(() => window.localStorage.getItem('sitesync-theme') || 'light')
  const [file, setFile] = useState(null)
  const [tool, setTool] = useState('pan')
  const [previewRole, setRole] = useState('member')
  const account = useAccountTickets()
  const role = account.mode === 'account' ? account.role || 'viewer' : previewRole
  const canCreateForRole = canTicketAction(role, 'add') && (account.mode === 'preview' || Boolean(account.role))
  const canPlaceTicket = canCreateForRole && !account.loading && !account.busy
  const [previewTicketState, dispatchTicket] = useReducer(ticketReducer, initialTickets)
  const ticketState = account.mode === 'account' ? { items: account.items } : previewTicketState
  const [pendingPosition, setPendingPosition] = useState(null)
  const [selectedTicketId, setSelectedTicketId] = useState(null)
  const [ticketMessage, setTicketMessage] = useState('')
  const [drawingReady, setDrawingReady] = useState(true)
  const [markups, dispatchMarkup] = useReducer(markupReducer, {})
  const [markupKey, setMarkupKey] = useState('')
  const [documentVersion, setDocumentVersion] = useState(0)
  const [page, setPage] = useState(1)
  const history = markups[page] || emptyHistory
  const pageTickets = ticketsForPage(ticketState.items, page)
  const selectedTicket = pageTickets.find(ticket => ticket.id === selectedTicketId)
  const [pageCount, setPageCount] = useState(1)
  const [pageRatio, setPageRatio] = useState(1600 / 1100)
  const [stageSize, setStageSize] = useState({ width: 936, height: 600 })
  const [previewUrl, setPreviewUrl] = useState('')
  const [zoom, setZoom] = useState(1)
  const fitWidth = Math.max(1, Math.min(1300, stageSize.width - 64, (stageSize.height - 64) * pageRatio))
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const viewerRef = useRef(null)
  const dragStart = useRef(null)
  const isPdf = file?.type === 'application/pdf' || file?.name?.toLowerCase().endsWith('.pdf')
  useEffect(() => {
    if (!file || isPdf) { setPreviewUrl(''); return }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file, isPdf])
  useEffect(() => {
    if (!viewerRef.current) return
    const observer = new ResizeObserver(([entry]) => setStageSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(viewerRef.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => { if (markupKey) saveMarkups(window.localStorage, markupKey, markups) }, [markupKey, markups])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem('sitesync-theme', theme)
  }, [theme])

  function chooseFile(event) {
    const selected = event.target.files?.[0]
    event.target.value = ''
    if (!selected) return
    const validation = validateDrawingFile(selected)
    // Do not reset the current drawing, tickets, markups, or page on a rejected file.
    if (!validation.valid) { setError(validation.error); return }
    setFile(selected); setPage(1); setPageCount(1); setPageRatio(1600 / 1100); resetView(); setError(''); endPan()
    const key = markupStorageKey(selected, account.mode === 'account' ? account.revisionId : '')
    setMarkupKey(key); setDrawingReady(false); setDocumentVersion(value => value + 1)
    dispatchMarkup({ type: 'load', state: loadMarkups(window.localStorage, key) }); setTool('pan')
    account.resetDrawing(); dispatchTicket({ type: 'reset' }); setSelectedTicketId(null); setPendingPosition(null); setTicketMessage('')
  }

  function changePage(nextPage) {
    if (!Number.isInteger(nextPage) || nextPage < 1 || nextPage > pageCount) return
    if (nextPage !== page && isPdf) setDrawingReady(false)
    setPage(nextPage); setPan({ x: 0, y: 0 }); setError('')
    setSelectedTicketId(null); setPendingPosition(null); setTicketMessage('')
  }

  async function createTicket(details) {
    if (!canPlaceTicket || !pendingPosition) return false
    if (account.mode === 'account') {
      setTicketMessage('')
      const ticket = await account.create(details, pendingPosition, page)
      if (!ticket) return false
      setSelectedTicketId(ticket.id); setPendingPosition(null); setTool('pan')
      setTicketMessage('Ticket saved to this drawing.')
      return true
    }
    dispatchTicket({ type: 'add', role, page, position: pendingPosition, ...details })
    setSelectedTicketId(ticketState.nextId)
    setPendingPosition(null)
    setTool('pan')
    setTicketMessage(`Ticket ${ticketState.nextId} placed on page ${page}.`)
    return true
  }

  function changeRole(nextRole) {
    if (!ticketRoles.includes(nextRole)) return
    setRole(nextRole); setPendingPosition(null); setTicketMessage('')
    if (tool === 'ticket') selectTool('pan')
  }
  function resetTicketInteraction() {
    setPendingPosition(null); setSelectedTicketId(null); setTicketMessage(''); selectTool('pan')
  }
  function changeTicketMode(nextMode) { resetTicketInteraction(); account.setMode(nextMode) }
  function changeRevision(id) { resetTicketInteraction(); void account.selectRevision(id) }
  async function ticketAction(action) {
    if (account.mode === 'account') {
      setTicketMessage('')
      const success = await account.action(action)
      if (success) setTicketMessage('Ticket saved.')
      return success
    }
    dispatchTicket({ ...action, role })
    setTicketMessage('Ticket updated.')
    return true
  }
  function selectTool(nextTool) {
    if (nextTool === 'ticket' && !canPlaceTicket) return
    endPan(); setTool(nextTool)
  }
  function editMarkup(type) { dispatchMarkup({ type, page }) }
  function markupKeyboard(event) {
    if (event.target !== event.currentTarget || !(event.ctrlKey || event.metaKey)) return
    if (event.key.toLowerCase() === 'z') {
      event.preventDefault(); editMarkup(event.shiftKey ? 'redo' : 'undo')
    } else if (event.key.toLowerCase() === 'y') {
      event.preventDefault(); editMarkup('redo')
    }
  }

  function zoomBy(amount) { setZoom(value => Math.min(3, Math.max(0.5, Math.round((value + amount) * 100) / 100))) }
  function resetView() { setZoom(1); setPan({ x: 0, y: 0 }) }
  function startPan(event) {
    if (event.button !== 0 || tool !== 'pan') return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStart.current = { x: event.clientX - pan.x, y: event.clientY - pan.y }
    setDragging(true)
  }
  function movePan(event) {
    if (!dragStart.current) return
    setPan({ x: event.clientX - dragStart.current.x, y: event.clientY - dragStart.current.y })
  }
  function endPan() { dragStart.current = null; setDragging(false) }
  function downloadFile() {
    if (!file) return
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    document.body.append(link)
    link.click()
    link.remove()
    // Let the browser start reading the file before releasing its URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  function savePlanData() {
    const data = exportPlanData({
      drawingName: file?.name || 'Level 01 Floor Plan',
      revisionId: account.revisionId,
      pageCount,
      tickets: ticketState.items,
      markups,
    })
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${(file?.name || 'plan').replace(/\.[^/.]+$/, '')}-data.json`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setTicketMessage('Plan data saved.')
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Layers3 size={19} /></div><span>SiteSync</span><button className="icon-button tiny" aria-label="Collapse sidebar"><ChevronsUpDown size={16} /></button></div>
      <button className="project-switch"><span className="project-avatar">H</span><span className="project-label"><strong>Harbor House</strong><small>Northfield Construction</small></span><ChevronDown size={16} /></button>
      <div className="nav-section"><div className="section-title">WORKSPACE</div>
        <button className="nav-item active"><Layers3 size={17} />Sheets <span className="nav-count">12</span></button>
        <button className="nav-item"><FileText size={17} />Tasks <span className="nav-count">8</span></button>
        <button className="nav-item"><FolderOpen size={17} />Documents</button>
      </div>
      <div className="nav-section sheets-section"><div className="section-heading"><span className="section-title">SHEETS</span><button className="icon-button tiny" aria-label="Sheet options"><Plus size={15} /></button></div>
        <div className="sheet-group">ARCHITECTURAL <ChevronDown size={13} /></div>
        <button className="sheet-item selected"><span className="sheet-code">A-101</span><span>Level 01 Floor Plan</span></button>
        <button className="sheet-item"><span className="sheet-code">A-102</span><span>Level 02 Floor Plan</span></button>
        <button className="sheet-item"><span className="sheet-code">A-201</span><span>Exterior Elevations</span></button>
        <div className="sheet-group muted-group">STRUCTURAL <ChevronDown size={13} /></div>
      </div>
      <div className="sidebar-bottom"><button className="nav-item"><Settings2 size={17} />Settings</button><div className="profile"><div className="profile-avatar">{account.mode === 'account' ? 'A' : 'RC'}</div><div><strong>{account.mode === 'account' ? account.user ? 'Account session' : 'Signed out' : 'Rukvith Challa'}</strong><small>{account.mode === 'account' ? 'Access is assigned per drawing' : 'Project member'}</small></div><MoreHorizontal size={18} /></div></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="breadcrumbs"><span>Harbor House</span><ChevronRight size={15} /><span>Sheets</span><ChevronRight size={15} /><strong>A-101</strong></div><div className="top-actions"><button className="icon-button" aria-label="Search"><Search size={18} /></button><button className="icon-button" aria-label="Notifications"><Bell size={18} /><i className="notification-dot" /></button><button className="icon-button theme-toggle" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} aria-pressed={theme === 'dark'} onClick={() => setTheme(current => current === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><div className="top-divider"/><button className="help-button"><CircleHelp size={17} />Help</button></div></header>
      <section className="content">
        <div className="sheet-heading"><div><div className="eyebrow">ARCHITECTURAL <span>•</span> CURRENT REVISION</div><h1>{file?.name || 'Level 01 Floor Plan'}</h1><p>{file ? account.mode === 'account' ? 'Drawing file stays local · account tickets are saved separately' : 'Local preview · changes are not uploaded' : 'Ground floor · Harbor House Residence'}</p></div><div className="heading-actions"><button className="button secondary" onClick={savePlanData} title="Save tickets and markups from this plan"><ArrowDownToLine size={16}/>Save plan data</button><button className="button secondary" onClick={downloadFile} disabled={!file}><ArrowDownToLine size={16}/>Download</button><button className="button primary" onClick={() => document.getElementById('file-input').click()}><Upload size={16}/>Upload drawing</button><input id="file-input" type="file" accept="application/pdf,image/png,image/jpeg,image/webp,image/gif" aria-describedby={error ? "drawing-file-error" : undefined} hidden onChange={chooseFile}/></div></div>
        {error && <p id="drawing-file-error" className="drawing-file-error" role="alert">{error}</p>}
        <AccountConnection account={account} hasFile={Boolean(file)} onModeChange={changeTicketMode} onRevisionChange={changeRevision} />
        {account.mode === 'preview' && <section className="role-preview" aria-label="Ticket role preview">
          <div><label htmlFor="ticket-role">Preview ticket role</label>
            <select id="ticket-role" value={role} onChange={event => changeRole(event.target.value)}>
              <option value="viewer">Viewer</option><option value="member">Member</option><option value="admin">Admin</option>
            </select>
          </div>
          <p>Local role preview · Viewer reads; Member creates, comments and updates progress; Admin also edits and closes tickets. Roles are simulated until account permissions are connected.</p>
        </section>}
        <div className="viewer-card">
          <div className="viewer-toolbar"><div className="toolbar-left"><div className="sheet-pill"><FileText size={15}/><span>{file?.name || 'A-101'}</span><ChevronDown size={14}/></div><span className="toolbar-separator"/><div className="drawing-tools" role="group" aria-label="Drawing tools"><button className={`tool-button ${tool === 'pan' ? 'active-tool' : ''}`} aria-label="Pan drawing" title="Pan drawing" aria-pressed={tool === 'pan'} onClick={() => selectTool('pan')}><Move size={16}/></button><button className={`tool-button ${tool === 'markup' ? 'active-tool' : ''}`} aria-label="Freehand markup" title="Freehand markup" disabled={!drawingReady} aria-pressed={tool === 'markup'} onClick={() => selectTool('markup')}><Pencil size={16}/></button><button className={`tool-button ${tool === 'ticket' ? 'active-tool' : ''}`} aria-label="Place ticket" title={canPlaceTicket ? "Place ticket" : account.mode === 'account' && !account.role ? "Sign in and select an assigned drawing" : role === 'viewer' ? "Your drawing access is read-only" : role === 'contractor' ? "Project Managers and Admins create tickets" : "Wait for the current request to finish"} disabled={!drawingReady || !canPlaceTicket} aria-pressed={tool === 'ticket'} onClick={() => selectTool('ticket')}><MapPin size={16}/></button><span className="toolbar-separator"/><button className="tool-button" aria-label="Undo markup" title="Undo markup" disabled={!history.past.length} onClick={() => editMarkup('undo')}><Undo2 size={16}/></button><button className="tool-button" aria-label="Redo markup" title="Redo markup" disabled={!history.future.length} onClick={() => editMarkup('redo')}><Redo2 size={16}/></button><button className="tool-button" aria-label="Clear page markups" title="Clear page markups (can be undone)" disabled={!history.present.length} onClick={() => editMarkup('clear')}><Trash2 size={16}/></button></div></div>
            <div className="toolbar-right"><button className="zoom-button" onClick={() => zoomBy(-0.1)} disabled={zoom <= 0.5} aria-label="Zoom out"><Minus size={16}/></button><button className="zoom-value" onClick={resetView} title="Reset zoom and pan" aria-label="Reset zoom and pan">{Math.round(zoom * 100)}%</button><button className="zoom-button" onClick={() => zoomBy(0.1)} disabled={zoom >= 3} aria-label="Zoom in"><Plus size={16}/></button><span className="toolbar-separator"/><button className="tool-button" onClick={resetView} title="Fit drawing"><RotateCcw size={16}/></button><button className="tool-button" onClick={downloadFile} disabled={!file} title="Download"><ArrowDownToLine size={16}/></button></div>
          </div>
          <div className="drawing-stage" ref={viewerRef} tabIndex={0} aria-label="Drawing viewer" onKeyDown={markupKeyboard} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} onLostPointerCapture={endPan} style={{ cursor: tool !== 'pan' ? 'crosshair' : dragging ? 'grabbing' : 'grab' }}>
            <DrawingSurface resetKey={`${documentVersion}-${page}-${tool}`} ready={drawingReady} tickets={pageTickets} selectedTicketId={selectedTicketId} onPlaceTicket={point => { if (canPlaceTicket) setPendingPosition(point) }} onSelectTicket={setSelectedTicketId} width={fitWidth} ratio={pageRatio} zoom={zoom} pan={pan} tool={tool} marks={history.present} onStroke={stroke => dispatchMarkup({ type: 'add', page, stroke })}>
              {!file ? <img className="sample-drawing" src={`data:image/svg+xml,${encodeURIComponent(demoDrawing)}`} alt="Sample architectural floor plan drawing" draggable="false"/> : isPdf ? <Document key={`${file.name}-${file.lastModified}`} file={file} onLoadSuccess={({ numPages }) => setPageCount(numPages)} onLoadError={() => setError('This PDF could not be opened. Try another file.')} loading={<div className="loading" role="status">Opening drawing…</div>} error={<div className="loading">Choose another PDF or image to continue.</div>}><Page pageNumber={page} width={fitWidth} onLoadSuccess={loadedPage => { const viewport = loadedPage.getViewport({ scale: 1 }); setPageRatio(viewport.width / viewport.height) }} onLoadError={() => setError('This PDF page could not be loaded. Try another page or file.')} onRenderError={() => setError('This PDF page could not be rendered. Try another page or file.')} loading={<div className="loading" role="status">Rendering page…</div>} onRenderSuccess={() => setDrawingReady(true)} renderTextLayer={false} renderAnnotationLayer={false} /></Document> : <img key={previewUrl} className="image-drawing" src={previewUrl || undefined} onLoad={event => { setPageRatio(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight); setDrawingReady(true) }} onError={() => setError('This image could not be opened. Try a PNG, JPEG, or another drawing.')} alt={file.name} draggable="false" />}
            </DrawingSurface>
            {!file && <div className="sample-badge">SAMPLE DRAWING · Upload a PDF or image to preview your sheet</div>}

          </div>
          <div className="viewer-footer"><div className="page-control"><button className="page-arrow" aria-label="Previous page" disabled={page <= 1} onClick={() => changePage(page - 1)}><ChevronLeft size={16}/></button><span>Page</span><input aria-label="Page number" value={page} onChange={event => { changePage(Number(event.target.value)) }} /><span>of {pageCount}</span><button className="page-arrow" aria-label="Next page" disabled={page >= pageCount} onClick={() => changePage(page + 1)}><ChevronRight size={16}/></button></div><div className="footer-status"><span className="green-dot"/> {tool === 'markup' ? 'Freehand markup' : tool === 'ticket' ? 'Place ticket' : 'Pan'} · {history.present.length} {history.present.length === 1 ? 'markup' : 'markups'} · {pageTickets.length} {pageTickets.length === 1 ? 'ticket' : 'tickets'} <span className="footer-divider"/> {Math.round(zoom * 100)}% zoom</div></div>
        </div>
        {ticketMessage && <p className="ticket-message" role="status">{ticketMessage}</p>}
        {tool === 'ticket' && <div className="ticket-placement-hint">Click a location on the drawing to place a ticket. <button className="button secondary" disabled={!drawingReady} onClick={() => setPendingPosition({ x: 0.5, y: 0.5 })}>Place at center</button></div>}
        {selectedTicket && <TicketDetails key={`${documentVersion}-${account.mode}-${account.revisionId}-${selectedTicket.id}-${role}`} ticket={selectedTicket} role={role} preview={account.mode === 'preview'} busy={account.busy || account.loading} onAction={ticketAction} onClose={() => setSelectedTicketId(null)} />}
        {pendingPosition && canCreateForRole && <TicketDialog account={account.mode === 'account'} page={page} onCreate={createTicket} onCancel={() => setPendingPosition(null)} />}
        <div className="details-row"><div className="sheet-details"><div className="detail-icon"><FileImage size={18}/></div><div><strong>Sheet information</strong><span>{file ? 'Local drawing · discipline and scale are not specified' : <>Sample metadata <b>·</b> Architectural <b>·</b> Scale: 1/8&quot; = 1&apos;-0&quot;</>}</span></div></div><button className="details-toggle">View details <ChevronDown size={15}/></button></div>
        <div className="upload-hint"><span>{account.mode === 'account' ? 'Account tickets use the selected saved drawing. Markups are saved on this device; downloads contain the original file.' : 'Tip: Use Pan, Freehand markup, or Place ticket. Markups are saved on this device; preview tickets stay in this tab.'}</span><button onClick={() => document.getElementById('file-input').click()}>Choose a drawing <Upload size={14}/></button></div>
      </section>
    </main>
  </div>
}

export default App
