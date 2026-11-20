import express, { type Request, type Router } from 'express'
import sharp from 'sharp'
import { ApiError, type MediaItem } from '../contracts.js'
import { asyncRoute, uuid, type Http } from '../http.js'
import { newId, objectName, readUpload } from '../files.js'
import { signedUrlSeconds } from './sheets.js'

// Server-side 320 px JPEG thumbnail (SDD 3.2). HEIC decoding depends on the
// platform's libvips build; when it is unavailable the photo has no thumbnail.
export async function thumbnail(bytes: Buffer): Promise<Buffer | null> {
  try { return await sharp(bytes, { failOn: 'error' }).rotate().resize({ width: 320, withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer() }
  catch { return null }
}

// S8 Media gallery: photos (≤10 MB) and videos (≤100 MB) attached to a ticket.
export function mediaRoutes(router: Router, http: Http) {
  const { gateway } = http

  async function ticketFor(req: Request, write = false) {
    const { token, actor } = await http.authenticate(req)
    const ticket = await gateway.find(token, uuid(req.params.id, 'ticket ID'))
    if (!ticket || !Object.hasOwn(actor.projects, ticket.project_id)) throw new ApiError(404, 'Ticket is not available')
    if (actor.role === 'contractor' && ticket.assignee_id !== actor.id) throw new ApiError(404, 'Ticket is not available')
    http.member(actor, ticket.project_id, { write })
    return { token, actor, ticket }
  }
  const view = async (token: string, item: MediaItem) => ({ ...item, storageKey: undefined, thumbnailKey: undefined,
    thumbnailUrl: item.thumbnailKey ? await gateway.signedUrl(token, 'media', item.thumbnailKey, signedUrlSeconds) : null })

  router.get('/tickets/:id/media', asyncRoute(async (req, res) => {
    const { token, ticket } = await ticketFor(req)
    const items = await gateway.listMedia(token, ticket.id)
    res.json({ media: await Promise.all(items.map(item => view(token, item))) })
  }))

  router.post('/tickets/:id/media', express.raw({ type: () => true, limit: '100mb' }), asyncRoute(async (req, res) => {
    const { token, actor, ticket } = await ticketFor(req, true)
    const file = readUpload(req, ['photo', 'video'])
    const mediaId = newId()
    const path = objectName(ticket.project_id, ticket.id, `${mediaId}.${file.ext}`)
    const stored: string[] = []
    try {
      await gateway.uploadObject(token, 'media', path, file.bytes, file.type); stored.push(path)
      let thumbnailKey: string | null = null
      if (file.kind === 'photo') {
        const thumb = await thumbnail(file.bytes)
        if (thumb) {
          thumbnailKey = objectName(ticket.project_id, ticket.id, `${mediaId}_thumb.jpg`)
          await gateway.uploadObject(token, 'media', thumbnailKey, thumb, 'image/jpeg'); stored.push(thumbnailKey)
        }
      }
      const item = await gateway.createMedia(token, { id: mediaId, ticketId: ticket.id, uploadedBy: actor.id, storageKey: path, thumbnailKey,
        mediaType: file.kind === 'video' ? 'video' : 'photo', mimeType: file.type, fileName: file.name, sizeBytes: file.bytes.length })
      res.status(201).json({ media: await view(token, item) })
    } catch (error) {
      for (const key of stored) await gateway.removeObject(token, 'media', key).catch(() => undefined)
      throw error
    }
  }))

  // Full-size view or download through a short-lived signed URL.
  router.get('/media/:id/url', asyncRoute(async (req, res) => {
    const { token, actor } = await http.authenticate(req)
    const item = await gateway.findMedia(token, uuid(req.params.id, 'media ID'))
    const ticket = item && await gateway.find(token, item.ticketId)
    if (!item || !ticket || !Object.hasOwn(actor.projects, ticket.project_id) || (actor.role === 'contractor' && ticket.assignee_id !== actor.id)) throw new ApiError(404, 'Media is not available')
    const url = await gateway.signedUrl(token, 'media', item.storageKey, signedUrlSeconds, req.query.download === '1' ? item.fileName : undefined)
    res.json({ url, mimeType: item.mimeType, mediaType: item.mediaType, fileName: item.fileName, expiresIn: signedUrlSeconds })
  }))
}
