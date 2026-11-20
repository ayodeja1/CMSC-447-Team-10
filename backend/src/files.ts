import { randomUUID } from 'node:crypto'
import type { Request } from 'express'
import { PDFDocument } from 'pdf-lib'
import { ApiError } from './contracts.js'

const MB = 1024 * 1024
export const fileKinds = {
  drawing: { types: ['application/pdf', 'image/png', 'image/jpeg'], max: 50 * MB, message: 'Unsupported file; the current drawing stays open.' },
  photo: { types: ['image/jpeg', 'image/png', 'image/heic', 'image/heif'], max: 10 * MB, message: 'Upload a JPEG, PNG, or HEIC photo up to 10 MB.' },
  video: { types: ['video/mp4', 'video/quicktime'], max: 100 * MB, message: 'Upload an MP4 or MOV video up to 100 MB.' },
  document: {
    types: ['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/csv',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    max: 50 * MB, message: 'Upload a PDF, image, Word, Excel or text file up to 50 MB.',
  },
} as const
export type FileKind = keyof typeof fileKinds
export const extensions: Record<string, string> = {
  'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/heic': 'heic', 'image/heif': 'heif', 'video/mp4': 'mp4', 'video/quicktime': 'mov',
  'text/plain': 'txt', 'text/csv': 'csv', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
}

// Content sniffing: the declared type must match the file's own bytes.
export function sniff(bytes: Buffer): string | null {
  const head = (length: number) => bytes.subarray(0, length)
  if (head(5).toString('latin1') === '%PDF-') return 'application/pdf'
  if (head(8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = bytes.subarray(8, 12).toString('latin1')
    if (['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return brand === 'mif1' || brand === 'msf1' ? 'image/heif' : 'image/heic'
    if (brand === 'qt  ') return 'video/quicktime'
    return 'video/mp4'
  }
  if (head(4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) return 'application/zip'
  return null
}

function textLike(bytes: Buffer) {
  const sample = bytes.subarray(0, 4096)
  return !sample.includes(0) && Buffer.from(sample.toString('utf8'), 'utf8').length >= sample.length - 4
}

export interface Upload { bytes: Buffer; type: string; name: string; ext: string }

// Validates a raw upload body (express.raw) against a kind's type/size rules.
export function readUpload(req: Request, kinds: FileKind | FileKind[]): Upload & { kind: FileKind } {
  const list = Array.isArray(kinds) ? kinds : [kinds]
  const declared = String(req.header('content-type') || '').split(';')[0].trim().toLowerCase()
  const kind = list.find(item => (fileKinds[item].types as readonly string[]).includes(declared))
  const message = fileKinds[list[0]].message
  if (!kind) throw new ApiError(400, list.length > 1 ? 'Upload a JPEG, PNG or HEIC photo up to 10 MB, or an MP4 or MOV video up to 100 MB.' : message)
  const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
  if (!bytes.length || bytes.length > fileKinds[kind].max) throw new ApiError(400, fileKinds[kind].message)
  const actual = sniff(bytes)
  const matches = declared === actual
    || (declared === 'image/heif' && actual === 'image/heic') || (declared === 'image/heic' && actual === 'image/heif')
    || (declared === 'video/quicktime' && actual === 'video/mp4') // many .mov files use an mp4-compatible brand
    || (declared.startsWith('application/vnd.openxmlformats') && actual === 'application/zip')
    || ((declared === 'text/plain' || declared === 'text/csv') && actual === null && textLike(bytes))
  if (!matches) throw new ApiError(400, fileKinds[kind].message)
  let name = 'upload'
  try { name = decodeURIComponent(String(req.header('x-file-name') || 'upload')) } catch { /* keep default */ }
  // Display name only: strip paths and control characters; storage keys never use it.
  name = name.replace(/[\\/]/g, '_').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 255) || 'upload'
  return { bytes, type: declared, name, ext: extensions[declared], kind }
}

export async function pdfPageCount(bytes: Buffer): Promise<number> {
  try {
    const document = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
    const count = document.getPageCount()
    if (!Number.isInteger(count) || count < 1) throw new Error('empty')
    return count
  } catch { throw new ApiError(400, 'This PDF could not be read. Export it again and retry.') }
}

export const objectName = (...parts: string[]) => parts.join('/')
export const newId = () => randomUUID()
