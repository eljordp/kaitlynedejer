import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { get } from '@vercel/blob'
import { checkOrigin, databaseRows } from '../server/dashboard.js'
import { mediaReview, mediaEnabled, mediaOwner } from '../server/media-access.js'
import { findRecord } from '../server/media-records.js'
import { outputKey, byteRange, variantType } from '../server/media-files.js'
import { readHistory } from '../src/settings-history.js'
import { isUpload, uploadReferences } from '../src/upload-model.js'

async function publishedOwner(id, variant) {
  if (mediaReview() || variant === 'thumb') return null
  const [row] = await databaseRows('site_settings?id=eq.1&select=owner_id,settings,revision')
  if (!row?.owner_id) return null
  // Ignore both private snapshots. A poster may be used without its movie.
  const { settings } = readHistory(row)
  return uploadReferences(settings.content, { publicOnly: true }).get(id)?.has(variant) ? row.owner_id : null
}

export default async function asset(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  const end = code => { res.statusCode = code; res.end() }
  if (!['GET', 'HEAD'].includes(req.method)) return end(405)
  try {
    const params = new URL(req.url, 'https://example.invalid').searchParams
    const id = params.get('id')
    const variant = params.get('variant')
    const draft = params.get('draft') === '1'
    if (!mediaEnabled() || !isUpload(id) || !['image', 'thumb', 'video', 'silent'].includes(variant)) return end(404)
    if (draft) checkOrigin(req)
    const owner = draft ? await mediaOwner(req, res) : await publishedOwner(id, variant)
    if (!owner) return end(404)
    const row = await findRecord(owner, id)
    const size = row?.sizes?.[variant]
    if (row?.status !== 'ready' || !Number.isSafeInteger(size) || size <= 0) return end(404)
    const range = byteRange(req.headers.range, size)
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
    if (!draft) res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=3600')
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
