import express, { type Router } from 'express'
import { ApiError, disciplines, type Discipline } from '../contracts.js'
import { asyncRoute, body, only, text, uuid, type Http } from '../http.js'
import { newId, objectName, pdfPageCount, readUpload } from '../files.js'

export const signedUrlSeconds = 15 * 60 // SDD 3.2: signed URLs expire after 15 minutes
const managers = ['admin', 'project_manager'] as const

// Projects → sheets (drawings) → revisions stored in the private "drawings" bucket.
export function sheetRoutes(router: Router, http: Http) {
  const { gateway } = http

  router.get('/projects/:id', asyncRoute(async (req, res) => {
    const { actor } = await http.authenticate(req)
    const id = uuid(req.params.id, 'project ID')
    const project = http.member(actor, id)
    res.json({ project: { id, ...project }, role: actor.role })
  }))

  router.get('/projects/:id/sheets', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    const id = uuid(req.params.id, 'project ID')
    http.member(actor, id)
    res.json({ sheets: await gateway.listSheets(token, id) })
  }))

  router.post('/projects/:id/sheets', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req, [...managers])
    const projectId = uuid(req.params.id, 'project ID')
    http.member(actor, projectId, { write: true })
    const input = body(req)
    only(input, ['title', 'sheetNumber', 'discipline'])
    const title = text(input.title, 120, 'Enter a sheet title of 120 characters or fewer.')
    const sheetNumber = text(input.sheetNumber ?? '', 20, 'Enter a sheet number of 20 characters or fewer.', { required: false })
    if (!(disciplines as readonly string[]).includes(String(input.discipline))) throw new ApiError(400, 'Choose a discipline')
    res.status(201).json({ sheet: await gateway.createSheet(token, { projectId, title, sheetNumber, discipline: input.discipline as Discipline }) })
  }))

  router.get('/sheets/:sheetId', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    const sheet = await gateway.sheet(token, uuid(req.params.sheetId, 'sheet ID'))
    if (!sheet || !Object.hasOwn(actor.projects, sheet.projectId)) throw new ApiError(404, 'Sheet is not available')
    res.json({ sheet })
  }))

  // Upload a new drawing revision: POST /api/drawings?sheetId=… with the file as
  // the raw body (Content-Type = file type, X-File-Name = original name).
  // The file is stored first; the revision row is inserted only afterwards (BR-10).
  router.post('/drawings', express.raw({ type: () => true, limit: '50mb' }), asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req, [...managers])
    const sheet = await gateway.sheet(token, uuid(req.query.sheetId, 'sheet ID'))
    if (!sheet || !Object.hasOwn(actor.projects, sheet.projectId)) throw new ApiError(404, 'Sheet is not available')
    http.member(actor, sheet.projectId, { write: true })
    const file = readUpload(req, 'drawing')
    const pageCount = file.type === 'application/pdf' ? await pdfPageCount(file.bytes) : 1
    const next = (sheet.revisions[0]?.revisionNo || 0) + 1
    const path = objectName(sheet.projectId, sheet.id, `rev-${next}-${newId()}.${file.ext}`)
    await gateway.uploadObject(token, 'drawings', path, file.bytes, file.type)
    try {
      const revision = await gateway.createRevision(token, { drawingId: sheet.id, storageKey: path, mimeType: file.type, pageCount, sizeBytes: file.bytes.length, uploadedBy: actor.id })
      res.status(201).json({ revision })
    } catch (error) {
      await gateway.removeObject(token, 'drawings', path).catch(() => undefined)
      throw error
    }
  }))

  router.get('/revisions/:id/file', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    const revision = await gateway.revision(token, uuid(req.params.id, 'drawing ID'))
    if (!revision) throw new ApiError(404, 'Drawing is not available')
    http.member(actor, revision.projectId)
    const sheet = req.query.download === '1' ? await gateway.sheet(token, revision.drawingId) : null
    const downloadName = sheet ? `${(sheet.sheetNumber ? sheet.sheetNumber + ' ' : '') + sheet.title} rev ${revision.revisionNo}.${revision.storageKey.split('.').pop()}`.replace(/[^\w .-]/g, '_') : undefined
    const url = await gateway.signedUrl(token, 'drawings', revision.storageKey, signedUrlSeconds, downloadName)
    res.json({ url, mimeType: revision.mimeType, pageCount: revision.pageCount, revisionNo: revision.revisionNo, expiresIn: signedUrlSeconds })
  }))
}
