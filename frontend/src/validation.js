// Field rules and messages from the UI Design Document, Section 4 (DV-xx).
// The server and database re-check every rule.
export const messages = {
  email: 'Enter a valid email address.', // DV-01, DV-14
  password: 'Enter your password.', // DV-02 (empty); wrong credentials come from the server
  drawingFile: 'Unsupported file; the current drawing stays open.', // DV-03
  drawingSize: 'Drawings must be 50 MB or smaller; the current drawing stays open.',
  title: 'Enter a ticket title.', // DV-07
  titleLength: 'Ticket title must be 120 characters or fewer.',
  description: 'Enter a ticket description.',
  descriptionLength: 'Description must be 4,000 characters or fewer.', // DV-08
  dueDate: 'Enter a valid date.', // DV-10
  permission: 'You do not have permission to make this change.', // DV-11
  comment: 'Enter a comment before posting.', // DV-13
  commentLength: 'Comments must be 2,000 characters or fewer.',
  emailExists: 'An account with this email already exists.', // DV-14
  displayName: 'Enter a name of 80 characters or fewer.', // DV-15
  newPassword: 'Password does not meet the minimum length.', // DV-16
  passwordMatch: 'Passwords do not match.', // DV-17
  photo: 'Upload a JPEG, PNG, or HEIC photo up to 10 MB.', // DV-18
  video: 'Upload an MP4 or MOV video up to 100 MB.', // DV-19
  projectName: 'Enter a project name of 120 characters or fewer.', // DV-21
  sheetTitle: 'Enter a sheet title of 120 characters or fewer.',
  sheetNumber: 'Enter a sheet number of 20 characters or fewer.',
  document: 'Upload a PDF, image, Word, Excel or text file up to 50 MB.',
}

export const limits = { email: 254, displayName: 80, passwordMin: 8, passwordMax: 72, title: 120, description: 4000, comment: 2000, projectName: 120, sheetNumber: 20 }
export const statusLabels = { open: 'Open', in_progress: 'In Progress', ready_for_review: 'Review', closed: 'Complete' }
export const statusOrder = ['open', 'in_progress', 'ready_for_review', 'closed']
export const disciplines = ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing', 'Civil', 'Landscape', 'General']
const MB = 1024 * 1024
export const fileRules = {
  drawing: { types: ['application/pdf', 'image/png', 'image/jpeg'], max: 50 * MB, message: messages.drawingFile },
  photo: { types: ['image/jpeg', 'image/png', 'image/heic', 'image/heif'], max: 10 * MB, message: messages.photo },
  video: { types: ['video/mp4', 'video/quicktime'], max: 100 * MB, message: messages.video },
  document: {
    types: ['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/csv',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    max: 50 * MB, message: messages.document,
  },
}
const extensionTypes = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', mov: 'video/quicktime', txt: 'text/plain', csv: 'text/csv', docx: fileRules.document.types[5], xlsx: fileRules.document.types[6] }

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const controlPattern = /[\u0000-\u001f\u007f]/
const text = value => typeof value === 'string' ? value.trim() : ''

export function emailError(email) {
  const value = text(email)
  return !value || value.length > limits.email || !emailPattern.test(value) ? messages.email : null
}

export function displayNameError(name) {
  const value = text(name)
  return !value || value.length > limits.displayName || controlPattern.test(name) ? messages.displayName : null
}

export function newPasswordErrors(password, confirm) {
  const errors = {}
  if (typeof password !== 'string' || password.length < limits.passwordMin || password.length > limits.passwordMax) errors.password = messages.newPassword
  if (confirm !== password) errors.confirmPassword = messages.passwordMatch
  return errors
}

export function ticketErrors({ title, description, dueDate } = {}) {
  const errors = {}
  if (!text(title)) errors.title = messages.title
  else if (text(title).length > limits.title) errors.title = messages.titleLength
  if (!text(description)) errors.description = messages.description
  else if (text(description).length > limits.description) errors.description = messages.descriptionLength
  if (dueDate && !validDate(dueDate)) errors.dueDate = messages.dueDate
  return errors
}

export function commentError(comment) {
  if (!text(comment)) return messages.comment
  return text(comment).length > limits.comment ? messages.commentLength : null
}

export function projectNameError(name) {
  const value = text(name)
  return !value || value.length > limits.projectName ? messages.projectName : null
}

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function fileType(file) {
  if (file?.type && file.type !== 'application/octet-stream') return file.type
  return extensionTypes[String(file?.name || '').split('.').pop().toLowerCase()] || ''
}

// Returns null when the file fits the rule, otherwise the rule's message.
export function fileError(file, kind) {
  const rule = fileRules[kind]
  if (!file || !rule) return rule?.message || 'Choose a file.'
  if (!rule.types.includes(fileType(file))) return rule.message
  if (!(file.size > 0) || file.size > rule.max) return kind === 'drawing' ? messages.drawingSize : rule.message
  return null
}

export function mediaKind(file) {
  const type = fileType(file)
  if (fileRules.photo.types.includes(type)) return 'photo'
  if (fileRules.video.types.includes(type)) return 'video'
  return null
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return ''
  if (bytes < 1024) return bytes + ' B'
  if (bytes < MB) return Math.round(bytes / 1024) + ' KB'
  return (bytes / MB).toFixed(1) + ' MB'
}
