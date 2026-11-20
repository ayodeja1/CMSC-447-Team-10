// Same-origin JSON client. The session lives in an HttpOnly cookie, so the
// browser never handles tokens and every permission is decided by the server.
export class ApiError extends Error {
  constructor(message, status = 0) { super(message); this.status = status }
}

export async function api(path, { method = 'GET', body, file, headers = {} } = {}, fetcher = fetch) {
  const init = { method, credentials: 'same-origin', headers: { ...headers } }
  if (file) {
    init.body = file
    init.headers['Content-Type'] = file.type || 'application/octet-stream'
    init.headers['X-File-Name'] = encodeURIComponent(file.name || 'upload')
  } else if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers['Content-Type'] = 'application/json'
  }
  let response
  try { response = await fetcher('/api' + path, init) }
  catch { throw new ApiError('SiteSync could not reach the server. Check your connection and try again.') }
  const type = response.headers?.get?.('content-type') || ''
  if (response.ok && type.startsWith('application/pdf')) return response.blob()
  let data = null
  try { data = await response.json() } catch { if (response.ok) throw new ApiError('The server returned an unreadable response.', response.status) }
  if (!response.ok) throw new ApiError(typeof data?.error === 'string' ? data.error : 'The request failed. Try again.', response.status)
  return data
}

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = name
  document.body.append(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
