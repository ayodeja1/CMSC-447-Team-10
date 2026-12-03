import type { Router } from 'express'
import { ApiError } from '../contracts.js'
import { asyncRoute, body, only, text, uuid, type Http } from '../http.js'

export const maxPoints = 2000

// Saved freehand markups per revision and page (FR-23) with named layers (FR-24).
export function markupRoutes(router: Router, http: Http) {
  const { gateway } = http

  async function revisionFor(req: Parameters<typeof http.authenticate>[0], write = false) {
    const { token, actor } = await http.authenticate(req)
    const revision = await gateway.revision(token, uuid(req.params.id, 'drawing ID'))
    if (!revision) throw new ApiError(404, 'Drawing is not available')
    http.member(actor, revision.projectId, { write })
    return { token, actor, revision }
  }

  router.get('/revisions/:id/markups', asyncRoute(async (req, res) => {
    const { token, revision } = await revisionFor(req)
    res.json({ markups: await gateway.listMarkups(token, revision.id) })
  }))

  router.post('/revisions/:id/markups', asyncRoute(async (req, res) => {
    const { token, actor, revision } = await revisionFor(req, true)
    const input = body(req)
    only(input, ['page', 'layer', 'points'])
    if (!Number.isInteger(input.page) || Number(input.page) < 1 || Number(input.page) > revision.pageCount) throw new ApiError(400, 'Invalid drawing page')
    const layer = text(input.layer ?? 'Default', 60, 'Layer names are 1 to 60 characters.')
    if (!Array.isArray(input.points) || !input.points.length || input.points.length > maxPoints) throw new ApiError(400, 'A markup needs between 1 and ' + maxPoints + ' points.')
    const points = input.points.map(point => {
      if (!Array.isArray(point) || point.length !== 2 || !point.every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1)) throw new ApiError(400, 'Markup points must be inside the drawing.')
      return [Math.round(point[0] * 1e4) / 1e4, Math.round(point[1] * 1e4) / 1e4] as [number, number]
    })
    res.status(201).json({ markup: await gateway.createMarkup(token, { revisionId: revision.id, page: Number(input.page), authorId: actor.id, layer, points }) })
  }))

  // Authors remove their own markups; Project Managers and Admins can remove any.
  router.delete('/markups/:id', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    const markup = await gateway.findMarkup(token, uuid(req.params.id, 'markup ID'))
    if (!markup) throw new ApiError(404, 'Markup is not available')
    const revision = await gateway.revision(token, markup.revisionId)
    if (!revision) throw new ApiError(404, 'Markup is not available')
    http.member(actor, revision.projectId, { write: true })
    if (markup.authorId !== actor.id && actor.role === 'contractor') throw new ApiError(403, 'You do not have permission to make this change.')
    await gateway.deleteMarkup(token, markup.id)
    res.json({ deleted: true })
  }))
}
