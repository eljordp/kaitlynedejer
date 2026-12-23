import { env } from 'node:process'
import { BlobPreconditionFailedError, get, put } from '@vercel/blob'
import { isUpload } from '../src/upload-model.js'
import { databaseConfigured, databaseRows, isRecord, RequestError, supabaseRequest } from './dashboard.js'
import { isRehearsal } from './editor-mode.js'

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const fixedFields = ['id', 'kind', 'bytes', 'name', 'type', 'createdAt']
const active = ['uploading', 'queued', 'processing']
const statuses = [...active, 'ready', 'cancelled', 'failed']
const hour = 3600000
const day = 24 * hour
const dailyFiles = 40
const dailyBytes = 1_000_000_000

function checkId(id) {
  if (!isUpload(id)) throw new RequestError(400, 'Invalid upload ID.')
}

function checkRow(row) {
  checkId(row?.id)
  if (!isRecord(row) || !['image', 'video'].includes(row.kind) ||
      typeof row.name !== 'string' || typeof row.type !== 'string' ||
      !Number.isSafeInteger(row.bytes) || row.bytes < 1 || !statuses.includes(row.status) ||
      !Number.isSafeInteger(row.version) || row.version < 1 ||
      ![row.createdAt, row.updatedAt].every(value => typeof value === 'string' && Number.isFinite(Date.parse(value))) ||
      ['owner', 'ownerId', 'owner_id'].some(key => Object.hasOwn(row, key))) {
    throw new Error('Invalid media record')
  }
  return row
}

function rehearsalStore(owner) {
  if (typeof owner !== 'string' || !uuid.test(owner)) throw new RequestError(401, 'Sign in with the owner account.')
  if (isRehearsal(env) && env.VERCEL_ENV === 'preview' && env.MEDIA_REHEARSAL === '1' &&
      env.BLOB_READ_WRITE_TOKEN?.trim() && /^[a-zA-Z0-9_-]+$/.test(env.VERCEL_DEPLOYMENT_ID ?? '')) {
    const options = { access: 'private', token: env.BLOB_READ_WRITE_TOKEN.trim(), abortSignal: AbortSignal.timeout(8000) }
    return {
      path: 'm2/rehearsal/' + owner + '/records.json', options,
      valid: entry => Number.isFinite(entry?.started) && Number.isFinite(entry.touched) && checkRow(entry.row),
      // The deployment ID is server-supplied and stays fixed across aliases and fresh browser cookies.
      quota: {
        path: 'm2/rehearsal/quota/' + env.VERCEL_DEPLOYMENT_ID + '.json', options,
        valid: entry => isUpload(entry?.id) && Number.isSafeInteger(entry.started) && entry.started >= 0 &&
          Number.isSafeInteger(entry.bytes) && entry.bytes > 0,
      },
    }
  }
  if (env.MEDIA_REHEARSAL === '1' || !databaseConfigured()) {
    throw new RequestError(503, 'Media storage is unavailable.')
  }
  return null
}

async function readSnapshot({ path, options, valid }) {
  // Never use a CDN copy for a conditional update.
  // Brotli responses have a weak ETag, which conditional writes reject.
  // Fetch the uncompressed representation to get the storage ETag.
  const result = await get(path, { ...options, useCache: false, headers: { 'Accept-Encoding': 'identity' } })
  if (!result) return { entries: [], etag: null }
  const etag = result.blob.etag
  const entries = await new Response(result.stream).json()
  if (!etag || etag === '*' || /^W\//i.test(etag) || !Array.isArray(entries) || !entries.every(valid)) {
    throw new Error('Invalid media snapshot')
  }
  return { entries, etag }
}

async function readRecords(owner, id) {
  const store = rehearsalStore(owner)
  if (store) {
    const { entries } = await readSnapshot(store)
    const since = Date.now() - day
    return entries.filter(({ row, started, touched }) =>
      id ? row.id === id : row.status === 'ready' || started > since || touched > since,
    ).map(entry => entry.row).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  }
  const rows = await databaseRows('rpc/dashboard_media_read', {
    method: 'POST', body: { p_owner: owner, p_id: id },
  })
  return rows.map(({ asset }) => checkRow(asset))
}

export async function listRecords(owner) {
  return readRecords(owner, null)
}

export async function findRecord(owner, id) {
  checkId(id)
  const [row] = await readRecords(owner, id)
  if (row && row.id !== id) throw new Error('Unexpected media record')
  return row ?? null
}

// Keep the rehearsal limits in sync with supabase/media.sql. Active slots
// and library capacity belong to a browser. Daily usage spans all browsers.
function checkCapacity(entries, row, now) {
  const other = entries.filter(entry => entry.row.id !== row.id)
  // Match transferWindow and leaseWindow in media-jobs.js.
  const busy = other.filter(({ row, touched }) => active.includes(row.status) &&
    touched > now - (row.status === 'uploading' ? hour / 2 : hour / 4)).length
  if (active.includes(row.status) && busy >= 4) return 'busy'
  if ((active.includes(row.status) || row.status === 'ready') &&
      busy + other.filter(entry => entry.row.status === 'ready').length >= 200) return 'full'
  return null
}

async function updateSnapshot(store, change, maxAttempts = 8) {
  const { path, options } = store
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const { entries, etag } = await readSnapshot(store)
    const next = await change(entries)
    if (typeof next === 'string') return next
    try {
      await put(path, JSON.stringify(next), {
        ...options, contentType: 'application/json', addRandomSuffix: false, ttlDays: 7,
        ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
      })
      return 'saved'
    } catch (error) {
      // A collision on first creation can also be a generic "already exists"
      // error. Only retry that write if a competing snapshot really appeared.
      if (error instanceof BlobPreconditionFailedError) continue
      if (etag || !(await readSnapshot(store)).etag) throw error
    }
  }
  throw new RequestError(409, 'The media library is busy. Try again.')
}

function reserveStart(quota, { id, bytes }) {
  return updateSnapshot(quota, entries => {
    const started = Date.now()
    const recent = entries.filter(entry => entry.started > started - day)
    if (recent.some(entry => entry.id === id)) return 'stale'
    if (recent.length >= dailyFiles || recent.reduce((sum, entry) => sum + entry.bytes, bytes) > dailyBytes) {
      return 'daily'
    }
    return [...recent, { id, started, bytes }]
  }, dailyFiles + 1)
}

async function writeSnapshot(store, version, row) {
  // Claim once before creating the browser record, even when a competing
  // tab makes us retry that record. Never issue a ticket on a failed claim.
  let reserved = false
  const outcome = await updateSnapshot(store, async entries => {
    const current = entries.find(entry => entry.row.id === row.id)
    if ((current?.row.version ?? 0) !== version) return 'stale'
    if (current && fixedFields.some(field => current.row[field] !== row[field])) return 'stale'
    const now = Date.now()
    const blocked = checkCapacity(entries, row, now)
    if (blocked) return blocked
    if (!current && !reserved) {
      const claim = await reserveStart(store.quota, row)
      if (claim !== 'saved') return claim
      reserved = true
    }
    if (current) Object.assign(current, { row, touched: now })
    else entries.push({ row, started: now, touched: now })
    return entries
  })
  // A racing tab took the last local slot. Release only this unstarted
  // reservation. An ambiguous storage failure must leave the charge intact.
  if (reserved && (outcome === 'busy' || outcome === 'full')) {
    await updateSnapshot(store.quota, entries => entries.filter(entry => entry.id !== row.id))
  }
  return outcome
}

async function writeDatabase(owner, version, row) {
  const result = await supabaseRequest('/rest/v1/rpc/dashboard_media_write', {
    method: 'POST', serviceRole: true, body: { p_owner: owner, p_version: version, p_asset: row },
  })
  if (!result.ok) throw new Error('Unable to save media record')
  return result.json()
}

async function writeRecord(owner, version, row) {
  const store = rehearsalStore(owner)
  const outcome = store ? await writeSnapshot(store, version, row) : await writeDatabase(owner, version, row)
  switch (outcome) {
    case 'saved': return row
    case 'stale':
      if (version > 0) return null
      throw new RequestError(409, 'This upload has already started.')
    case 'unauthorized': throw new RequestError(401, 'Sign in with the owner account.')
    case 'daily': throw new RequestError(429, 'The 24-hour upload limit is 40 files or 1 GB. Try again later.')
    case 'busy': throw new RequestError(429, 'Wait for one of your four current uploads to finish.')
    case 'full': throw new RequestError(429, 'The media library has reached its 200-file limit.')
    default: throw new Error('Unexpected media storage response')
  }
}

export async function reserveRecord(owner, row) {
  checkRow(row)
  if (row.version !== 1 || row.status !== 'uploading') throw new Error('Invalid upload reservation')
  return writeRecord(owner, 0, row)
}

export async function replaceRecord(owner, prior, next) {
  checkRow(prior)
  checkRow(next)
  if (next.version !== prior.version + 1 || fixedFields.some(field => prior[field] !== next[field])) {
    throw new Error('Invalid media update')
  }
  return writeRecord(owner, prior.version, next)
}
