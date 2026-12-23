import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { get } from '@vercel/blob'
import { checkOrigin, databaseRows } from '../server/dashboard.js'
import { mediaReview, mediaEnabled, mediaOwner, authorizedThumbnail } from '../server/media-access.js'
import { findRecord } from '../server/media-records.js'
import { outputKey, byteRange, variantType } from '../server/media-files.js'
import { readHistory } from '../src/settings-history.js'
import { isUpload, uploadReferences } from '../src/upload-model.js'

async function publishedOwner(id, variant) {
  const [row] = await databaseRows('site_settings?id=eq.1&select=owner_id,settings,revision')
  if (!row?.owner_id) return null
  // Ignore both private snapshots. A poster may be used without its movie.
  const { settings } = readHistory(row)
  return uploadReferences(settings.content, { publicOnly: true }).get(id)?.has(variant) ? row.owner_id : null
}

// Cache only the published lookup on a warm instance for a short burst
// of Safari probes/seeks. No bytes, draft rows or failed lookups go here.
const recent = new Map()

async function locate(req, res, id, variant, draft) {
  if (draft) checkOrigin(req)
  if (req.headers['x-media-thumbnail'] !== undefined) {
    return draft && variant === 'thumb' ? authorizedThumbnail(req, id) : null
  }
  if (!draft && (mediaReview() || variant === 'thumb')) return null
  const key = id + '/' + variant
  const movie = !draft && variantType(variant) === 'video/mp4'
  if (movie && req.headers.range) {
    const hit = recent.get(key)
    if (hit?.until > Date.now()) return hit
  }
  const owner = draft ? await mediaOwner(req, res) : await publishedOwner(id, variant)
  const row = owner && await findRecord(owner, id)
  if (movie) {
    recent.delete(key)
    if (row?.status === 'ready' && row.sizes?.[variant] > 0) {
      if (recent.size >= 64) recent.delete(recent.keys().next().value)
      recent.set(key, { owner, row: { id, status: 'ready', audio: row.audio, outputVersion: row.outputVersion,
        sizes: { [variant]: row.sizes[variant] } }, until: Date.now() + 30_000 })
    }
  }
  return { owner, row }
}

export default async function asset(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  const end = code => { res.statusCode = code; res.end() }
  if (!['GET', 'HEAD'].includes(req.method)) return end(405)
  try {
    const query = req.url.slice(req.url.indexOf('?'))
    const params = new URLSearchParams(query)
    const id = params.get('id')
    const variant = params.get('variant')
    const draft = params.get('draft') === '1'
    if (!mediaEnabled() || !isUpload(id) || !['image', 'thumb', 'video', 'silent'].includes(variant)) return end(404)
    // Compare the raw query too. URL parsing alone normalizes alternate
    // encodings, duplicate keys and empty fields into the same cache target.
    if (query !== '?id=' + id + '&variant=' + variant + (draft ? '&draft=1' : '')) return end(404)
    const { owner, row } = await locate(req, res, id, variant, draft) || {}
    if (!owner) return end(404)
    const size = row?.sizes?.[variant]
    if (row?.status !== 'ready' || !Number.isSafeInteger(size) || size <= 0) return end(404)
    const etag = '"' + id + '-' + variant + '-' + row.outputVersion + '"'
    const ifRange = req.headers['if-range']
    const range = ifRange && ifRange !== etag ? null : byteRange(req.headers.range, size)
    if (range === false) {
      res.setHeader('Content-Range', 'bytes */' + size)
      return end(416)
    }
    const path = outputKey(owner, row, variant)
    const length = range ? range.end - range.start + 1 : size
    const contentRange = range && 'bytes ' + range.start + '-' + range.end + '/' + size
    let source
    if (req.method !== 'HEAD') {
      source = await get(path, { access: 'private', ...(range && {
        headers: { Range: 'bytes=' + range.start + '-' + range.end },
      }) })
      if (!source) return end(404)
      if (source.blob.size !== length || (range && source.headers.get('content-range') !== contentRange)) {
        await source.stream.cancel()
        return end(502)
      }
    }
    if (!draft) {
      res.setHeader('ETag', etag)
      if (range) {
        // Allow the player to reuse validated bytes without ever putting a
        // partial body in the shared cache at the full asset's URL.
        res.setHeader('Cache-Control', 'private, max-age=60, must-revalidate')
        res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
      } else if (req.method === 'GET') {
        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=3600')
      }
    }
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Content-Type', variantType(variant))
    res.setHeader('Content-Length', length)
    if (range) res.setHeader('Content-Range', contentRange)
    res.statusCode = range ? 206 : 200
    if (!source) return res.end()
    await pipeline(Readable.fromWeb(source.stream), res)
  } catch (error) {
    if (res.headersSent || res.destroyed) return
    return end([401, 403].includes(error.status) ? 404 : 503)
  }
}
