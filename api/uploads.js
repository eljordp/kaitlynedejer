import { checkOrigin, jsonHeaders, readJson, RequestError, sendJson } from '../server/dashboard.js'
import { mediaEnabled, mediaOwner, thumbnailGrant } from '../server/media-access.js'
import { beginUpload, controlUpload, libraryItem } from '../server/media-jobs.js'
import { listRecords } from '../server/media-records.js'

export default async function uploads(req, res) {
  jsonHeaders(res)
  try {
    if (!['GET', 'POST'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST')
      throw new RequestError(405, 'Use GET or POST.')
    }
    checkOrigin(req)
    if (!mediaEnabled() && req.method === 'GET') return sendJson(res, 200, { available: false, items: [] })
    const owner = await mediaOwner(req, res, req.method === 'GET')
    if (req.method === 'GET') {
      const items = (await listRecords(owner)).map(row => ({
        ...libraryItem(row), thumbnail: thumbnailGrant(req, owner, row),
      }))
      return sendJson(res, 200, { available: true, items })
    }
    const input = await readJson(req, 4096)
    const result = input.action === 'start' ? await beginUpload(owner, input) : await controlUpload(owner, input)
    return sendJson(res, 200, result)
  } catch (err) {
    if (err instanceof RequestError) return sendJson(res, err.status, { error: err.message })
    return sendJson(res, 503, { error: 'The media library is temporarily unavailable. Please try again.' })
  }
}
