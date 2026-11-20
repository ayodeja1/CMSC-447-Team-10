import express, { type Router } from 'express'
import { ApiError } from '../contracts.js'
import { asyncRoute, body, only, uuid, type Http } from '../http.js'
import { newId, objectName, readUpload } from '../files.js'
import { signedUrlSeconds } from './sheets.js'

const managers = ['admin', 'project_manager'] as const

// Per-project documents: everyone on the project downloads; managers upload/delete.
export function documentRoutes(router: Router, http: Http) {
  const { gateway } = http

  router.get('/projects/:id/documents', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    const projectId = uuid(req.params.id, 'project ID')
    http.member(actor, projectId)
    const documents = await gateway.listDocuments(token, projectId)
    res.json({ documents: documents.map(({ storageKey: _key, ...item }) => item) })
  }))

  router.post('/projects/:id/documents', express.raw({ type: () => true, limit: '50mb' }), asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req, [...managers])
    const projectId = uuid(req.params.id, 'project ID')
    http.member(actor, projectId, { write: true })
    const file = readUpload(req, 'document')
    const documentId = newId()
    const path = objectName(projectId, `${documentId}.${file.ext}`)
    await gateway.uploadObject(token, 'documents', path, file.bytes, file.type)
    try {
      const { storageKey: _key, ...document } = await gateway.createDocument(token, { id: documentId, projectId, fileName: file.name, storageKey: path, mimeType: file.type, sizeBytes: file.bytes.length, uploadedBy: actor.id })
      res.status(201).json({ document })
    } catch (error) {
      await gateway.removeObject(token, 'documents', path).catch(() => undefined)
      throw error
    }
  }))

  router.get('/documents/:id/url', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    const document = await gateway.findDocument(token, uuid(req.params.id, 'document ID'))
    if (!document || !Object.hasOwn(actor.projects, document.projectId)) throw new ApiError(404, 'Document is not available')
    res.json({ url: await gateway.signedUrl(token, 'documents', document.storageKey, signedUrlSeconds, document.fileName), expiresIn: signedUrlSeconds })
  }))

  router.delete('/documents/:id', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req, [...managers])
    const document = await gateway.findDocument(token, uuid(req.params.id, 'document ID'))
    if (!document || !Object.hasOwn(actor.projects, document.projectId)) throw new ApiError(404, 'Document is not available')
    http.member(actor, document.projectId, { write: true })
    await gateway.deleteDocument(token, document.id)
    // The row is gone first so nothing points at a missing file; a failed file
    // removal leaves an orphan the Storage policy still lets managers delete.
    await gateway.removeObject(token, 'documents', document.storageKey).catch(() => undefined)
    res.json({ deleted: true })
  }))

  // In-app notifications for the signed-in user.
  router.get('/notifications', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    res.json({ notifications: await gateway.listNotifications(token, actor.id, 100) })
  }))
  router.get('/notifications/unread-count', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    res.json({ count: await gateway.unreadCount(token, actor.id) })
  }))
  router.post('/notifications/read', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    const input = body(req)
    only(input, ['ids', 'all'])
    let ids: string[] | null = null
    if (input.all === true && input.ids === undefined) ids = null
    else if (Array.isArray(input.ids) && input.ids.length > 0 && input.ids.length <= 200 && input.all === undefined) ids = input.ids.map(value => uuid(value, 'notification ID'))
    else throw new ApiError(400, 'Send { all: true } or a list of notification ids')
    res.json({ marked: await gateway.markRead(token, actor.id, ids) })
  }))
}
