import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { env } from 'node:process'
import { authenticatedOwner, dashboardSession } from './dashboard-auth.js'
import { databaseConfigured, databaseRows, RequestError } from './dashboard.js'
import { isRehearsal } from './editor-mode.js'
import { uuidPattern } from '../src/settings-history.js'
import { isUpload } from '../src/upload-model.js'

const cookieName = '__Host-media-review'
export const mediaReview = () => env.VERCEL_ENV === 'preview' && env.MEDIA_REHEARSAL === '1'
export function mediaEnabled() {
  return !!env.BLOB_READ_WRITE_TOKEN?.trim() &&
    (mediaReview() || (!isRehearsal(env) && env.MEDIA_REHEARSAL !== '1' && databaseConfigured()))
}

// No write token or queue signing material is ever returned to the browser.
export function sign(scope, fields) {
  if (!mediaEnabled()) throw new RequestError(503, 'Uploads are not configured.')
  return createHmac('sha256', env.BLOB_READ_WRITE_TOKEN)
    .update(JSON.stringify([mediaReview() ? 'review' : 'site', scope, ...fields])).digest('hex')
}

export function matches(signature, expected) {
  return typeof signature === 'string' && /^[a-f0-9]{64}$/.test(signature) &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
}

function session(req) {
  if (!mediaReview()) return dashboardSession(req)
  return (req.headers.cookie || '').split(';').map(s => s.trim())
    .find(s => s.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
}

// Only mint these while listing a pinned owner's ready items. A grant is
// useless without that very same HttpOnly session, including after sign-out.
export function thumbnailGrant(req, owner, row) {
  const binding = session(req)
  const size = row.sizes?.thumb
  if (!binding || row.status !== 'ready' || !Number.isSafeInteger(row.outputVersion) ||
    !Number.isSafeInteger(size) || size < 1) return undefined
  const fields = [owner, row.outputVersion, size, Date.now() + 5 * 60_000].join('.')
  return fields + '.' + sign('thumb', [binding, row.id, fields])
}

export function authorizedThumbnail(req, id) {
  const binding = session(req)
  const grant = req.headers['x-media-thumbnail']
  if (!binding || typeof grant !== 'string' || grant.length > 170) return null
  const fields = grant.slice(0, grant.lastIndexOf('.'))
  const [owner, version, size, expires] = fields.split('.')
  const mac = grant.slice(fields.length + 1)
  if (!uuidPattern.test(owner) || !(Number(expires) > Date.now()) ||
    !matches(mac, sign('thumb', [binding, id, fields]))) return null
  return { owner, row: { id, status: 'ready', outputVersion: Number(version), sizes: { thumb: Number(size) } } }
}

export async function mediaOwner(req, res, create = false) {
  if (!mediaEnabled()) throw new RequestError(503, 'Uploads are not configured.')
  if (mediaReview()) {
    // Only enabled on the separate, deployment-protected review project.
    // One private library per browser. Never consult the production account.
    const [owner, expires, mac] = (session(req) || '').split('.')
    if (uuidPattern.test(owner) && Number(expires) > Date.now() &&
      matches(mac, sign('browser', [owner, expires]))) return owner
    if (!create) throw new RequestError(401, 'Reopen the dashboard to start a review session.')
    const id = randomUUID()
    const until = String(Date.now() + 7 * 86400000)
    const cookie = [id, until, sign('browser', [id, until])].join('.')
    res.setHeader('Set-Cookie', cookieName + '=' + cookie + '; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Strict')
    return id
  }

  // A matching verified email alone is insufficient, even for thumbnails.
  const id = await authenticatedOwner(req)
  const [pinned] = await databaseRows('site_settings?id=eq.1&owner_id=eq.' + id + '&select=owner_id')
  if (pinned?.owner_id !== id) throw new RequestError(401, 'Sign in with the owner account.')
  return id
}

export function folder(owner, id) {
  if (!uuidPattern.test(owner) || !isUpload(id)) throw new RequestError(400, 'Invalid media identifier.')
  return 'm2/' + (mediaReview() ? 'rehearsal/' : 'site/') + owner + '/' + id + '/'
}

export const sourceKey = (owner, row) => folder(owner, row.id) + 'original'
export function changeRow(row, updates) {
  return { ...row, ...updates, version: row.version + 1, updatedAt: new Date().toISOString() }
}
