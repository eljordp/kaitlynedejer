import { mediaImage } from '../media-url.js'
import { isUpload, uploadInfo } from '../upload-model.js'

async function request(body) {
  const response = await fetch('/api/uploads', {
    method: body ? 'POST' : 'GET', cache: 'no-store', redirect: 'error', credentials: 'same-origin',
    signal: AbortSignal.timeout(25000),
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const error = new Error(data?.error || 'Couldn’t reach the upload service. Please try again.')
    error.status = response.status
    throw error
  }
  return data
}

async function transfer(file, ticket, signal, progress) {
  const { put } = await import('@vercel/blob/client')
  await put(ticket.pathname, file, {
    access: 'private', token: ticket.token, contentType: ticket.contentType,
    multipart: file.size > 8_000_000, abortSignal: signal,
    onUploadProgress: event => progress(Math.min(100, Math.round(event.percentage))),
  })
}

const busy = item => ['uploading', 'queued', 'processing'].includes(item?.status)
const failure = 'Upload interrupted. Please try again.'

// The library only returns choices. It never writes a slot, even when an
// upload resolves after the editor has closed or switched to another item.
export function createLibrary(api = request, send = transfer) {
  let snapshot = { loading: true, available: false, items: [], error: '' }
  let revision = 0
  const listeners = new Set()
  const files = new Map()
  const active = new Map()
  const retrying = new Map()
  const thumbs = new Map()
  let renewing
  function emit(patch) {
    snapshot = { ...snapshot, ...patch }
    listeners.forEach(listener => listener())
  }
  const lookup = id => snapshot.items.find(item => item.id === id || item.localId === id)
  function patch(localId, values) {
    const item = lookup(localId)
    if (!item || (values.version && item.version > values.version)) return
    const next = { ...item, ...values, localId }
    if (next.status === 'ready') {
      files.delete(localId)
      next.canRetry = false
      next.error = ''
    }
    const items = snapshot.items.filter(row => row === item || row.id !== next.id)
    emit({ items: items.map(row => row === item ? next : row) })
  }

  async function refresh() {
    const version = ++revision
    const before = new Set(snapshot.items)
    try {
      const { available, items } = await api()
      if (version !== revision) return
      const ids = new Set(items.map(item => item.id))
      const local = snapshot.items.filter(item => !ids.has(item.id) &&
        (item.localId && (!before.has(item) || !isUpload(item.id) || busy(item) || files.has(item.localId))))
      for (const row of items) {
        const item = lookup(row.id)
        if (item && (item.version > row.version || (row.status === 'uploading' && item.localId))) {
          local.push(item)
        } else if (row.status === 'cancelled' && files.has(item?.localId)) {
          // A failed transfer retires its server ticket. This tab still has
          // the original file, so it can retry with a fresh ticket.
          const failed = item.status === 'failed'
          local.push({ ...row, localId: item.localId, canRetry: true,
            status: failed ? 'failed' : 'cancelled', error: failed ? item.error : '' })
        } else {
          if (item && (['ready', 'queued', 'processing'].includes(row.status) || row.canRetry)) files.delete(item.localId)
          const retry = retrying.get(row.id)
          local.push({ ...row, localId: item?.localId, canRetry: row.canRetry && (!retry || retry.version !== row.version) })
        }
      }
      emit({ items: local, available, error: '', loading: false })
    } catch (error) {
      if (version === revision) emit({ loading: false, error: error.status === 401
        ? 'Your session ended. Refresh the dashboard to sign in again.' : 'Couldn’t refresh your uploads. Try again.' })
    }
  }

  // One private library read authorizes its ready thumbnails. When a grant
  // expires while the page is open, renew the list once for all visible rows.
  async function readThumb(id) {
    let item = lookup(id)
    if (item?.status !== 'ready') return null
    for (let attempt = 0; attempt < 2; attempt++) {
      if (item?.thumbnail) {
        const response = await fetch(mediaImage(id, 'thumb'), {
          credentials: 'same-origin', cache: 'no-store', redirect: 'error',
          headers: { 'X-Media-Thumbnail': item.thumbnail }, signal: AbortSignal.timeout(20000),
        })
        if (response.ok && response.headers.get('content-type') === 'image/jpeg') return response.blob()
        if (response.status !== 404) return null
      }
      if (attempt || !lookup(id)) break
      if (lookup(id)?.thumbnail === item?.thumbnail) {
        renewing ??= refresh().finally(() => { renewing = null })
        await renewing
      }
      item = lookup(id)
    }
    return null
  }

  function thumbnail(id) {
    if (!thumbs.has(id)) {
      const task = readThumb(id).catch(() => null).then(blob => {
        if (!blob && thumbs.get(id) === task) thumbs.delete(id)
        return blob
      })
      thumbs.set(id, task)
    }
    return thumbs.get(id)
  }

  async function run(localId, file, info) {
    const control = new AbortController()
    active.set(localId, control)
    const current = () => active.get(localId) === control && !control.signal.aborted && busy(lookup(localId))
    let record
    try {
      const result = await api({ action: 'start', ...info, size: file.size })
      record = result.item
      if (!current()) {
        await api({ action: 'cancel', id: record.id }).catch(() => {})
        return
      }
      patch(localId, record)
      await send(file, result.ticket, control.signal, progress => {
        if (current() && lookup(localId)?.status === 'uploading') patch(localId, { progress })
      })
      if (!current()) return
      files.delete(localId)
      if (lookup(localId)?.status === 'uploading') patch(localId, { status: 'queued', progress: 100 })
      // The queue also has an independent delayed check. A lost confirmation
      // after a successful PUT must never create another copy of the file.
      const final = await api({ action: 'complete', id: record.id }).catch(() => null)
      if (current() && final) patch(localId, final.item)
    } catch (error) {
      if (!current()) return
      // The worker may have claimed a successful PUT before the transport
      // reported a connection error. Never interrupt a job already processing.
      if (lookup(localId).status !== 'uploading') {
        files.delete(localId)
        return
      }
      const result = record && await api({ action: 'cancel', id: record.id }).catch(() => null)
      if (!current()) return
      if (result?.item.status === 'ready') patch(localId, result.item)
      else patch(localId, { ...result?.item, status: 'failed', canRetry: true,
        error: !record && error.status ? error.message : failure })
    } finally {
      if (active.get(localId) === control) active.delete(localId)
    }
  }

  function add(file, kind) {
    const localId = crypto.randomUUID()
    let info, error
    try { info = uploadInfo(file, kind) }
    catch (err) { error = err.message }
    const item = { id: localId, localId, name: info?.name || file.name, kind,
      status: info ? 'uploading' : 'failed', error, progress: 0, canRetry: false }
    emit({ items: [item, ...snapshot.items] })
    if (info) {
      files.set(localId, { file, info })
      void run(localId, file, info)
    }
    return localId
  }

  async function cancel(id) {
    const item = lookup(id)
    if (!item || !busy(item)) return
    const key = item.localId || id
    retrying.delete(item.id)
    active.get(key)?.abort()
    patch(key, { status: 'cancelled', canRetry: files.has(key) })
    const serverId = item.id
    if (isUpload(serverId)) {
      try {
        const server = await api({ action: 'cancel', id: serverId })
        if (lookup(key)?.id === serverId) patch(key, { ...server.item, canRetry: files.has(key) })
      } catch {
        if (lookup(key)?.id === serverId && lookup(key)?.status === 'cancelled') {
          if (!files.has(key)) patch(key, item)
          emit({ error: 'Couldn’t confirm cancellation. Refresh your uploads.' })
        }
      }
    }
  }

  async function retry(id) {
    const item = lookup(id)
    if (!item?.canRetry || retrying.has(item.id) || !['failed', 'cancelled'].includes(item.status)) return
    const key = item.localId || id
    const pending = files.get(key)
    if (pending) {
      // A failed transfer needs a fresh single-use ticket. Keep the stable UI
      // key and ignore events from an older attempt.
      patch(key, { id: key, version: 0, status: 'uploading', progress: 0, error: '', canRetry: false })
      void run(key, pending.file, pending.info)
      return
    }
    // Retry the existing conversion without transferring the file again.
    // A concurrent poll must not re-enable Retry or roll a newer job back.
    const current = () => retrying.get(item.id) === item
    retrying.set(item.id, item)
    try {
      patch(key, { canRetry: false })
      const result = await api({ action: 'retry', id: item.id })
      if (current()) patch(key, result.item)
    } catch {
      const latest = lookup(key)
      if (current() && latest?.status === 'failed' && latest.version === item.version) {
        patch(key, { canRetry: true })
        emit({ error: 'Couldn’t restart processing. Refresh and try again.' })
      }
    } finally {
      if (current()) retrying.delete(item.id)
    }
  }

  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    getSnapshot: () => snapshot, refresh, add, cancel, retry, thumbnail,
    stop() {
      revision++
      for (const controller of active.values()) controller.abort()
      active.clear()
      retrying.clear()
      thumbs.clear()
      renewing = null
      files.clear()
      snapshot = { loading: true, available: false, items: [], error: '' }
    },
  }
}
