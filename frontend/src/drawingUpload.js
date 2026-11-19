// Local drawing preview validation. The future upload API MUST validate files server-side too.
export const MAX_DRAWING_BYTES = 50 * 1024 * 1024

const typesByExtension = {
  pdf: ['application/pdf'],
  png: ['image/png'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  webp: ['image/webp'],
  gif: ['image/gif'],
}

export function validateDrawingFile(file) {
  if (!file || typeof file.name !== 'string' || !Number.isFinite(file.size) || file.size <= 0) {
    return { valid: false, error: 'Choose a non-empty PDF or image drawing. The current drawing stays open.' }
  }

  const extension = file.name.split('.').pop()?.toLowerCase()
  const allowedTypes = typesByExtension[extension]
  if (!allowedTypes) {
    return { valid: false, error: 'Unsupported file. Choose a PDF, PNG, JPEG, WebP, or GIF drawing. The current drawing stays open.' }
  }
  if (file.size > MAX_DRAWING_BYTES) {
    return { valid: false, error: 'This drawing exceeds the 50 MB limit. Choose a smaller file. The current drawing stays open.' }
  }

  // Some browser/OS combinations leave File.type blank. When supplied, it must
  // agree with the file extension; an extension or MIME alone cannot prove
  // that the bytes are safe. The PDF/image viewer handles corrupt file errors.
  const mime = typeof file.type === 'string' ? file.type.toLowerCase() : ''
  if (mime && !allowedTypes.includes(mime)) {
    return { valid: false, error: 'The drawing file type does not match its extension. The current drawing stays open.' }
  }
  return { valid: true, error: '' }
}
