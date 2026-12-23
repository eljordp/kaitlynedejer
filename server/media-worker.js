import { createReadStream, createWriteStream } from 'node:fs'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { get, put } from '@vercel/blob'
import { convert } from './media-convert.js'
import { sourceKey, mediaReview, changeRow } from './media-access.js'
import { outputKey, variantType } from './media-files.js'
import { validJob } from './media-queue.js'
import { findRecord, replaceRecord } from './media-records.js'
import { transferWindow, leaseWindow } from './media-jobs.js'

export class AwaitingTransfer extends Error {}

const handlers = {
  read: findRecord, replace: replaceRecord, get, put, convert,
}

// At-least-once delivery. Claim one version before doing expensive work.
// Output paths are versioned too, so stale workers cannot overwrite a retry.
export async function processUpload(message, deps = handlers) {
  if (!validJob(message)) return
  const { owner, id, version } = message
  const row = await deps.read(owner, id)
  if (!row) return
  const overdue = Date.now() - Date.parse(row.updatedAt) > leaseWindow
  const recovery = row.status === 'processing' && row.jobVersion === version && overdue
  if (!recovery && (row.version !== version || !['queued', 'uploading'].includes(row.status))) return
  if (recovery && row.attempts >= 3) {
    return deps.replace(owner, row, changeRow(row, { status: 'failed', retryable: false,
      error: 'Processing timed out. Upload a shorter clip.' }))
  }
  const source = await deps.get(sourceKey(owner, row), { access: 'private', useCache: false,
    abortSignal: AbortSignal.timeout(120000) })
  if (!source) {
    if (Date.now() - Date.parse(row.createdAt) < transferWindow) throw new AwaitingTransfer()
    return deps.replace(owner, row, changeRow(row, { status: 'failed', retryable: false,
      error: 'The transfer didn’t finish. Choose the file again.' }))
  }
  if (source.blob.pathname !== sourceKey(owner, row) || source.blob.size !== row.bytes ||
      source.blob.contentType !== row.type) {
    await source.stream.cancel()
    return deps.replace(owner, row, changeRow(row, { status: 'failed', retryable: false,
      error: 'The uploaded file did not match the selected file.' }))
  }
  const claimed = changeRow(row, { status: 'processing', jobVersion: version,
    attempts: recovery ? row.attempts + 1 : Math.max(1, row.attempts || 0) })
  let accepted
  try { accepted = await deps.replace(owner, row, claimed) }
  finally { if (!accepted) await source.stream.cancel() }
  if (!accepted) return
  let dir
  let stage = 'transfer'
  try {
    dir = await mkdtemp(join(tmpdir(), 'media-'))
    const file = join(dir, 'source')
    await pipeline(Readable.fromWeb(source.stream), createWriteStream(file, { flags: 'wx', mode: 0o600 }))
    if ((await stat(file)).size !== row.bytes) throw new Error('Incomplete upload')
    stage = 'conversion'
    const result = await deps.convert(file, row.kind, join(dir, 'web'))
    stage = 'storage'
    // Check for cancellation again before writing any web copies.
    if ((await deps.read(owner, id))?.version !== claimed.version) return
    stage = 'outputs'
    const ready = changeRow(claimed, {
      status: 'ready', outputVersion: claimed.version, width: result.width, height: result.height,
      duration: result.durationSeconds, audio: !!result.audio, sizes: {}, error: '',
    })
    for (const variant of row.kind === 'video' ? ['image', 'thumb', 'video', 'silent'] : ['image', 'thumb']) {
      if (variant === 'silent' && !result.audio) {
        ready.sizes.silent = ready.sizes.video
        continue
      }
      const path = result[variant + 'Path']
      const size = (await stat(path)).size
      if (!size) throw new Error('Empty output')
      ready.sizes[variant] = size
      await deps.put(outputKey(owner, ready, variant), createReadStream(path), {
        access: 'private', addRandomSuffix: false, allowOverwrite: false,
        contentType: variantType(variant), multipart: size > 8_000_000,
        ...(mediaReview() ? { ttlDays: 7 } : {}),
      })
    }
    // If a cancel won the race, these private copies remain unreachable.
    stage = 'finish'
    await deps.replace(owner, claimed, ready)
  } catch (error) {
    // Keep client metadata, signed URLs and decoder text out of logs.
    if (deps === handlers) console.error('Media job failed', stage,
      /^[a-zA-Z]{1,48}$/.test(error.name) ? error.name : 'Error',
      /^E[A-Z_]{2,30}$/.test(error.code) ? error.code : '')
    const invalid = stage === 'conversion' && /^(Expected |Invalid |Unsupported )/.test(error.message)
    const hint = row.kind === 'video'
      ? 'Use an H.264 or HEVC clip up to 90 seconds, or choose a photo.'
      : 'Try a JPEG or PNG export.'
    await deps.replace(owner, claimed, changeRow(claimed, {
      status: 'failed', retryable: !invalid,
      error: stage === 'conversion' ? 'Couldn’t process this file. ' + hint : 'Processing stopped. Please try again.',
    }))
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true })
  }
}
