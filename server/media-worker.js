import { createReadStream, createWriteStream } from 'node:fs'
import { rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { setTimeout as pause } from 'node:timers/promises'
import { get, put } from '@vercel/blob'
import { convert } from './media-convert.js'
import { sourceKey, mediaReview, changeRow } from './media-access.js'
import { outputKey, variantType } from './media-files.js'
import { validJob } from './media-queue.js'
import { findRecord, replaceRecord } from './media-records.js'
import { transferWindow, leaseWindow } from './media-jobs.js'
import { withScratch, WorkerBusy } from './media-scratch.js'

export class AwaitingTransfer extends Error {}

export function retryMediaJob(error, metadata) {
  // Waiting for the local slot or the phone does not use a processing attempt.
  if (error instanceof WorkerBusy || error instanceof AwaitingTransfer) return { afterSeconds: 60 }
  return metadata.deliveryCount >= 5 ? { acknowledge: true } : { afterSeconds: 30 }
}

const handlers = {
  read: findRecord, replace: replaceRecord, get, put, convert,
}

function matchesSource(source, path, row) {
  return source && source.blob.pathname === path && source.blob.size === row.bytes &&
    source.blob.contentType === row.type
}

// Storage can respond with valid metadata and still interrupt the body.
// Re-open the same immutable object within the original transfer budget.
// Never hand a truncated file to the decoder or ask the phone to upload it again.
async function download(deps, initial, path, options, file, owner, claimed) {
  let source = initial
  for (let attempt = 0; ; attempt++) {
    if (attempt) {
      if ((await deps.read(owner, claimed.id))?.version !== claimed.version) return false
      await pause(250 * attempt, undefined, { signal: options.abortSignal })
      source = await deps.get(path, options)
      if (!matchesSource(source, path, claimed)) {
        await source?.stream.cancel()
        throw new Error('Source changed')
      }
    }
    try {
      await pipeline(Readable.fromWeb(source.stream), createWriteStream(file, { flags: 'wx', mode: 0o600 }))
      if ((await stat(file)).size !== claimed.bytes) throw new Error('Incomplete upload')
      return true
    } catch (error) {
      if (attempt >= 2 || options.abortSignal.aborted) throw error
      if (deps === handlers) console.warn('Retrying private media read',
        error.message === 'Incomplete upload' ? 'length' : 'stream', attempt + 1)
      await rm(file, { force: true })
    }
  }
}

// At-least-once delivery. Claim one version before doing expensive work.
// Output paths are versioned too, so stale workers cannot overwrite a retry.
export async function processUpload(message, deps = handlers) {
  if (!validJob(message)) return
  return withScratch(dir => processInScratch(message, deps, dir))
}

async function processInScratch({ owner, id, version }, deps, dir) {
  const row = await deps.read(owner, id)
  if (!row) return
  const overdue = Date.now() - Date.parse(row.updatedAt) > leaseWindow
  const recovery = row.status === 'processing' && row.jobVersion === version && overdue
  if (!recovery && (row.version !== version || !['queued', 'uploading'].includes(row.status))) return
  if (recovery && row.attempts >= 3) {
    return deps.replace(owner, row, changeRow(row, { status: 'failed', retryable: false,
      error: 'Processing timed out. Upload a shorter clip.' }))
  }
  const path = sourceKey(owner, row)
  const options = { access: 'private', useCache: false, headers: { 'Accept-Encoding': 'identity' },
    abortSignal: AbortSignal.timeout(120000) }
  const source = await deps.get(path, options)
  if (!source) {
    if (Date.now() - Date.parse(row.createdAt) < transferWindow) throw new AwaitingTransfer()
    return deps.replace(owner, row, changeRow(row, { status: 'failed', retryable: false,
      error: 'The transfer didn’t finish. Choose the file again.' }))
  }
  if (!matchesSource(source, path, row)) {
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
  let stage = 'transfer'
  try {
    const file = join(dir, 'source')
    if (!await download(deps, source, path, options, file, owner, claimed)) return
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
  }
}
