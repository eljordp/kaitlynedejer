import { randomUUID } from 'node:crypto'
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client'
import { uploadInfo, isUpload } from '../src/upload-model.js'
import { RequestError } from './dashboard.js'
import { reserveRecord, findRecord, replaceRecord } from './media-records.js'
import { sourceKey, changeRow } from './media-access.js'
import { enqueue } from './media-queue.js'

export const transferWindow = 30 * 60_000
export const leaseWindow = 15 * 60_000

export function libraryItem(row) {
  const { id, name, kind, width, height, duration, createdAt, version } = row
  const age = Date.now() - Date.parse(row.updatedAt)
  const expired = (row.status === 'uploading' && age > transferWindow) ||
    (['queued', 'processing'].includes(row.status) && age > leaseWindow)
  const status = expired ? 'failed' : row.status
  const canRetry = status === 'failed' && row.status !== 'uploading' && row.retryable !== false &&
    (row.attempts || 0) < 3 && Date.now() - Date.parse(createdAt) < 86400000
  return {
    id, name, kind, createdAt, version, status, canRetry, width, height, duration,
    error: expired ? (canRetry ? 'Processing stopped. Try again.' : 'Upload interrupted. Choose the file again.') : row.error,
  }
}

async function schedule(owner, row, delay = 0) {
  try { await enqueue(owner, row, delay) }
  catch {
    await replaceRecord(owner, row, changeRow(row, {
      status: 'failed', retryable: row.status !== 'uploading',
      error: 'Couldn’t start processing. Try again.',
    }))
    throw new RequestError(503, 'Processing is unavailable. Try again shortly.')
  }
}

export async function beginUpload(owner, input) {
  let file
  try { file = uploadInfo(input, input.kind) }
  catch (err) { throw new RequestError(400, err.message) }
  const time = new Date().toISOString()
  const row = await reserveRecord(owner, {
    ...file, id: 'upload-' + randomUUID(), status: 'uploading', version: 1,
    createdAt: time, updatedAt: time, attempts: 0,
  })
  // Queue an independent check *before* returning the ticket. Even if the
  // phone locks after storage accepts the upload, the job still gets picked up.
  await schedule(owner, row, 45)
  const pathname = sourceKey(owner, row)
  const token = await generateClientTokenFromReadWriteToken({
    pathname, allowedContentTypes: [row.type], maximumSizeInBytes: row.bytes,
    validUntil: Date.now() + 15 * 60_000, addRandomSuffix: false, allowOverwrite: false, ttlDays: 2,
  })
  return { item: libraryItem(row), ticket: { pathname, token, contentType: row.type } }
}

export async function controlUpload(owner, { id, action }) {
  if (!isUpload(id) || !['complete', 'cancel', 'retry'].includes(action)) {
    throw new RequestError(400, 'Check the upload request.')
  }
  // Re-read on a race with the worker. Cancellation must never overwrite a
  // completed record and an old confirmation must never restart processing.
  for (let i = 0; i < 3; i++) {
    const row = await findRecord(owner, id)
    if (!row) throw new RequestError(404, 'Upload not found.')
    let next
    if (action === 'cancel') {
      if (['ready', 'cancelled'].includes(row.status)) return { item: libraryItem(row) }
      next = changeRow(row, { status: 'cancelled', error: '', retryable: false })
    } else {
      if (action === 'complete' && row.status !== 'uploading') return { item: libraryItem(row) }
      if (action === 'retry' && !libraryItem(row).canRetry) {
        throw new RequestError(409, 'Refresh the library or choose the file again.')
      }
      next = changeRow(row, { status: 'queued', error: '', attempts: (row.attempts || 0) + 1 })
    }
    if (!await replaceRecord(owner, row, next)) continue
    if (next.status === 'queued') await schedule(owner, next)
    return { item: libraryItem(next) }
  }
  throw new RequestError(409, 'The upload changed. Refresh the library.')
}
