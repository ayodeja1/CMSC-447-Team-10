import { useEffect, useRef, useState } from 'react'
import { drawingPoint, strokePath } from './markup.js'

export default function DrawingSurface({ width, ratio, zoom, pan, tool, marks, onStroke, ready, resetKey, tickets, selectedTicketId, onPlaceTicket, onSelectTicket, children }) {
  const [draft, setDraft] = useState([])
  const gesture = useRef(null)

  useEffect(() => { gesture.current = null; setDraft([]) }, [resetKey])

  function begin(event) {
    if (!ready || tool === 'pan' || event.button !== 0 || gesture.current) return
    event.stopPropagation()
    const point = drawingPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
    if (!point) return
    if (tool === 'ticket') { onPlaceTicket(point); return }
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = { pointerId: event.pointerId, points: [point] }
    setDraft([point])
  }

  function extend(event) {
    if (gesture.current?.pointerId !== event.pointerId) return
    const point = drawingPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
    if (!point) return
    const points = [...gesture.current.points, point]
    gesture.current.points = points
    setDraft(points)
  }

  function finish(event) {
    if (gesture.current?.pointerId !== event.pointerId) return
    extend(event)
    onStroke({ points: gesture.current.points })
    gesture.current = null
    setDraft([])
  }

  function cancel() { gesture.current = null; setDraft([]) }

  return <div className="drawing-surface" style={{ width, height: width / ratio, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
    {children}
    <svg className="markup-layer" aria-label="Drawing markups" viewBox="0 0 1 1" preserveAspectRatio="none"
      style={{ pointerEvents: ready && tool !== 'pan' ? 'auto' : 'none' }}
      onPointerDown={begin} onPointerMove={extend} onPointerUp={finish}
      onPointerCancel={cancel} onLostPointerCapture={cancel}>
      {marks.map((stroke, index) => <path key={stroke.id || index} className="markup-stroke" d={strokePath(stroke.points)} />)}
      {draft.length > 0 && <path className="markup-stroke draft-stroke" d={strokePath(draft)} />}
    </svg>
    {ready && tickets.map(ticket => <button key={ticket.id} type="button"
      className={`ticket-pin ${selectedTicketId === ticket.id ? 'selected-pin' : ''}`}
      aria-label={`Open ticket ${ticket.number || ticket.id}: ${ticket.title}`} title={`Ticket ${ticket.number || ticket.id}: ${ticket.title}`}
      style={{ left: `${ticket.position.x * 100}%`, top: `${ticket.position.y * 100}%`, transform: `translate(-50%, -50%) scale(${1 / zoom})` }}
      onPointerDown={event => event.stopPropagation()} onClick={() => onSelectTicket(ticket.id)}>{ticket.number || ticket.id}</button>)}
  </div>
}
