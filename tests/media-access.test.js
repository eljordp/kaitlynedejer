import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { env } from 'node:process'
import test, { beforeEach } from 'node:test'
import uploads from '../api/uploads.js'
import asset from '../api/asset.js'
import { mediaOwner } from '../server/media-access.js'
import { byteRange } from '../server/media-files.js'
import { saveSettings } from '../server/dashboard-settings.js'
import { defaultSettings } from '../src/site-defaults.js'
import { schemaVersion, storedRow } from '../src/settings-history.js'
import { uploadReferences, uploadInfo } from '../src/upload-model.js'
import { mediaImage, mediaVideo } from '../src/media-url.js'

const owner = randomUUID()
const id = 'upload-' + randomUUID()
const host = 'example.invalid'
const now = new Date().toISOString()
const record = {
  id, kind: 'video', name: 'clip.mov', type: 'video/quicktime', bytes: 1234, status: 'ready',
  version: 4, outputVersion: 3, createdAt: now, updatedAt: now, sizes: { image: 50, silent: 90, video: 100, thumb: 20 },
}
const video = () => {
  const result = structuredClone(defaultSettings)
  result.content.classes.eventMedia.video = id
  return result
}

beforeEach(t => {
  Object.assign(env, {
    VERCEL_ENV: 'production', MEDIA_REHEARSAL: '', EDITOR_REHEARSAL: '', ADMIN_EMAIL: 'owner@example.invalid',
    SUPABASE_URL: 'https://' + host, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test', SUPABASE_ANON_KEY: 'sb_publishable_test',
    BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_example_test',
  })
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network request') })
})

function database({ settings = defaultSettings, draft = null, previous = null, pinned = owner, files = [record] } = {}) {
  const updates = []
  fetch.mock.mockImplementation(async (url, opts) => {
    const target = new URL(url)
    assert.equal(target.host, host)
    switch (target.pathname) {
      case '/auth/v1/user':
        return Response.json({ id: owner, email: env.ADMIN_EMAIL, email_confirmed_at: now })
      case '/rest/v1/site_settings':
        if (opts.method === 'PATCH') {
          updates.push(JSON.parse(opts.body))
          return Response.json([{ revision: 3 }])
        }
        return Response.json([{ owner_id: pinned, ...storedRow({ settings, revision: 2, draft, previous }) }])
      case '/rest/v1/rpc/dashboard_media_read':
        assert.equal(JSON.parse(opts.body).p_owner, owner)
        return Response.json(files.map(asset => ({ asset })))
      default: throw new Error('Unexpected request')
    }
  })
  return updates
}

function res() {
  return {
    headers: {}, setHeader(k, v) { this.headers[k] = v },
    end(body) { this.body = body && JSON.parse(body) },
  }
}
async function route(handler, changes = {}, headers = {}) {
  const output = res()
  await handler({ method: 'GET', ...changes, headers: { host, origin: 'https://' + host, ...headers } }, output)
  return output
}
const head = (variant, extra = '', headers) => route(asset, {
  method: 'HEAD', url: '/api/asset?id=' + id + '&variant=' + variant + extra,
}, headers)

test('an ordinary Vercel preview cannot access any storage or enable a review by URL', async () => {
  env.VERCEL_ENV = 'preview'
  assert.deepEqual((await route(uploads, { url: '/?review=1' })).body, { available: false, items: [] })
  assert.equal((await route(uploads, { method: 'POST' })).statusCode, 503)
  env.VERCEL_ENV = 'production'
  env.MEDIA_REHEARSAL = '1'
  assert.equal((await route(uploads)).body.available, false)
  assert.equal(fetch.mock.callCount(), 0)
})

test('private media needs the same origin, a valid session and the pinned owner ID', async () => {
  const cookie = '__Host-dashboard=test'
  database({ pinned: randomUUID() })
  assert.equal((await route(uploads, { method: 'POST' }, { origin: 'https://other.invalid', cookie })).statusCode, 403)
  assert.equal((await route(uploads)).statusCode, 401)
  assert.equal((await head('image', '&draft=1')).statusCode, 404)
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal((await route(uploads, {}, { cookie })).statusCode, 401)
  assert.equal((await head('video', '&draft=1', { cookie })).statusCode, 404)
  database()
  const library = await route(uploads, {}, { cookie })
  assert.equal(library.statusCode, 200)
  assert.equal(library.headers['Cache-Control'], 'private, no-store')
  assert.equal(library.body.items[0].id, id)
  assert.ok(!('sizes' in library.body.items[0]))
  assert.equal((await head('video', '&draft=1', { cookie })).headers['Cache-Control'], 'private, no-store')
  assert.equal((await route(uploads, { method: 'POST', body: { action: 'start', size: 1, kind: 'image', name: 'a.svg' } }, { cookie, 'content-type': 'application/json' })).statusCode, 400)
})

test('review sessions are per-browser, signed and restricted to the isolated deployment mode', async () => {
  Object.assign(env, { VERCEL_ENV: 'preview', MEDIA_REHEARSAL: '1' })
  const response = res()
  const first = await mediaOwner({ headers: {} }, response, true)
  const cookie = response.headers['Set-Cookie'].split(';')[0]
  assert.match(response.headers['Set-Cookie'], /HttpOnly; Secure; SameSite=Strict/)
  assert.equal(await mediaOwner({ headers: { cookie } }, res()), first)
  await assert.rejects(mediaOwner({ headers: { cookie: cookie.replace(first, owner) } }, res()), { status: 401 })
  assert.notEqual(await mediaOwner({ headers: {} }, res(), true), first)
})

test('public assets only serve the published variant, excluding private drafts, restore history and library thumbnails', async () => {
  database({ draft: video(), previous: video() })
  assert.equal((await head('silent')).statusCode, 404)
  database({ settings: video() })
  assert.equal((await head('silent')).statusCode, 200)
  for (const key of ['thumb', 'original', 'video', 'image']) assert.equal((await head(key)).statusCode, 404)
  const settings = video()
  settings.content.classes.eventMedia.video = ''
  settings.content.hero.photos[0].image = id
  database({ settings })
  assert.equal((await head('image')).statusCode, 200)
  assert.equal((await head('video')).statusCode, 404)
  assert.equal((await head('silent')).statusCode, 404)
  settings.content.classes.sculptMedia.video = id
  settings.content.classes.eventMedia.video = id
  assert.deepEqual(uploadReferences(settings.content).get(id), new Set(['image', 'video', 'silent']))
  database({ settings, files: [{ ...record, status: 'processing' }] })
  assert.equal((await head('image')).statusCode, 404)
})

test('draft, publish and restore reject foreign, unavailable and mismatched IDs before saving', async () => {
  for (const action of ['draft', 'publish', 'restore']) {
    for (const files of [[], [{ ...record, kind: 'image' }], [{ ...record, status: 'queued' }]]) {
      const writes = database({ files, previous: video() })
      await assert.rejects(saveSettings(owner, { schemaVersion, revision: 2, action, settings: video() }), { status: 400 })
      assert.equal(writes.length, 0)
    }
    const writes = database({ previous: video() })
    await saveSettings(owner, { schemaVersion, revision: 2, action, settings: video() })
    assert.equal(writes.length, 1)
    assert.equal(JSON.stringify(writes[0]).includes('clip.mov'), false)
  }
})

test('hidden sections retain selections without authorizing playback, even with a shared poster', () => {
  const { content } = video()
  content.brand.posts[0].video = id
  content.about.photos[0].image = id
  content.look = { sections: ['classes', 'about', 'brands'].map(id => ({ id, show: false })) }
  const visible = () => uploadReferences(content, { publicOnly: true }).get(id)
  assert.equal(visible(), undefined)
  assert.deepEqual(uploadReferences(content).get(id), new Set(['image', 'video', 'silent']))
  content.hero.photos[0].image = id
  assert.deepEqual(visible(), new Set(['image']))
  content.look.sections[0].show = true
  assert.deepEqual(visible(), new Set(['image', 'silent']))
})

test('single byte ranges, suffixes, malformed and out of bounds requests', async () => {
  assert.deepEqual(byteRange('bytes=0-1', 90), { start: 0, end: 1 })
  assert.deepEqual(byteRange('bytes=5-', 90), { start: 5, end: 89 })
  assert.deepEqual(byteRange('bytes=-5', 90), { start: 85, end: 89 })
  for (const range of ['bytes=-0', 'bytes=90-', 'bytes=9-8', 'bytes=0-1,3-4', 'bytes=-', 'junk']) {
    assert.equal(byteRange(range, 90), false)
  }
  database({ settings: video() })
  const probe = await head('silent', '', { range: 'bytes=0-1' })
  assert.equal(probe.statusCode, 206)
  assert.equal(probe.headers['Content-Range'], 'bytes 0-1/90')
  assert.equal(probe.headers['Content-Length'], 2)
  assert.equal((await head('silent', '', { range: 'bytes=90-' })).statusCode, 416)
})

test('format, byte limits, and URL generation keep private paths and user URLs out of settings', () => {
  assert.equal(uploadInfo({ name: 'IMG.HEIC', size: 1 }, 'image').type, 'image/heic')
  assert.equal(uploadInfo({ name: 'IMG.MOV', size: 250000000 }, 'video').type, 'video/quicktime')
  assert.throws(() => uploadInfo({ name: 'x.MOV', size: 250000001 }, 'video'))
  assert.throws(() => uploadInfo({ name: 'x.png', size: 30000001 }, 'image'))
  assert.throws(() => uploadInfo({ name: 'x.png', size: 3, type: 'text/html' }, 'image'))
  assert.equal(mediaImage(id), '/api/asset?id=' + id + '&variant=image')
  assert.equal(mediaVideo(id, true), '/api/asset?id=' + id + '&variant=silent')
  assert.equal(mediaVideo('sculpt-class'), '/video/sculpt-class.mp4')
})

test('only the exact canonical asset query reaches storage', async () => {
  for (const query of [
    '', 'id=' + id, 'variant=video&id=' + id, 'id=' + id + '&variant=video&',
    'id=' + id + '&variant=video&anything', 'id=' + id + '&variant=video&v=42',
    'id=' + id + '&variant=video&draft=0', 'id=' + id + '&variant=video&draft=1&draft=1',
    'id=' + id + '&variant=video&variant=video', 'id=' + id + '&draft=1&variant=video',
    'id=' + id + '&variant=%76ideo', 'id=' + id.replace('-', '%2D') + '&variant=video',
    'id=' + id + '&variant=video&&draft=1', 'id=' + id + '&variant=video&draft=%31',
    'id=' + id + '&variant=video&id=' + id, 'id=' + id + '&VARIANT=video',
  ]) {
    const result = await route(asset, { url: '/api/asset?' + query })
    assert.equal(result.statusCode, 404, query)
    assert.equal(result.headers['Cache-Control'], 'private, no-store')
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('warm public seeks reuse published metadata only, expire promptly and never share-cache a 206', async t => {
  const settings = video()
  const clip = 'upload-' + randomUUID()
  const head = (variant, extra, headers) => route(asset, {
    method: 'HEAD', url: '/api/asset?id=' + clip + '&variant=' + variant + extra,
  }, headers)
  settings.content.classes.sculptMedia.video = clip
  settings.content.classes.eventMedia.video = clip
  database({ settings, files: [{ ...record, id: clip }] })
  const start = Date.now()
  const clock = t.mock.method(Date, 'now', () => start)
  const probe = await head('video', '', { range: 'bytes=0-1' })
  assert.equal(probe.statusCode, 206)
  assert.equal(probe.headers['Vercel-CDN-Cache-Control'], 'no-store')
  assert.match(probe.headers['Cache-Control'], /^private,/)
  assert.equal(fetch.mock.callCount(), 2)
  const seek = await head('video', '', { range: 'bytes=20-40', 'if-range': probe.headers.ETag })
  assert.equal(seek.statusCode, 206)
  assert.equal(seek.headers['Content-Length'], 21)
  assert.equal(fetch.mock.callCount(), 2)
  const different = await head('video', '', { range: 'bytes=20-40', 'if-range': '"previous"' })
  assert.equal(different.statusCode, 200)
  assert.equal(different.headers['Content-Length'], 100)
  assert.equal((await head('video', '&draft=1', { range: 'bytes=0-1' })).statusCode, 404)
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal((await head('silent', '', { range: 'bytes=0-1' })).statusCode, 206)
  assert.equal(fetch.mock.callCount(), 4)
  database()
  clock.mock.mockImplementation(() => start + 31000)
  assert.equal((await head('video', '', { range: 'bytes=0-1' })).statusCode, 404)
})

test('200 ready thumbnails use a single session check, pin check and records query', async () => {
  const files = Array.from({ length: 200 }, () => ({ ...record, id: 'upload-' + randomUUID() }))
  database({ files })
  const cookie = '__Host-dashboard=owner.test'
  const library = await route(uploads, {}, { cookie })
  assert.equal(library.body.items.length, 200)
  assert.equal(fetch.mock.callCount(), 3)
  for (const item of library.body.items) {
    assert.ok(item.thumbnail)
    const url = mediaImage(item.id, 'thumb') + '&draft=1'
    const result = await route(asset, { method: 'HEAD', url }, { cookie, 'x-media-thumbnail': item.thumbnail })
    assert.equal(result.statusCode, 200)
    assert.equal(result.headers['Content-Length'], 20)
    assert.equal(result.headers['Cache-Control'], 'private, no-store')
  }
  assert.equal(fetch.mock.callCount(), 3)
})

test('thumbnail grants expire, cannot cross sessions, ids or variants, and never authorize a pending file', async t => {
  const cookie = '__Host-dashboard=owner.test'
  database({ files: [record, { ...record, id: 'upload-' + randomUUID(), status: 'processing' }] })
  const [ready, pending] = (await route(uploads, {}, { cookie })).body.items
  assert.equal(pending.thumbnail, undefined)
  const headers = { cookie, 'x-media-thumbnail': ready.thumbnail }
  assert.equal((await head('thumb', '', headers)).statusCode, 404)
  assert.equal((await head('video', '&draft=1', headers)).statusCode, 404)
  assert.equal((await head('image', '&draft=1', headers)).statusCode, 404)
  assert.equal((await head('thumb', '&draft=1', { ...headers, cookie: '' })).statusCode, 404)
  assert.equal((await head('thumb', '&draft=1', { ...headers, cookie: '__Host-dashboard=other' })).statusCode, 404)
  assert.equal((await head('thumb', '&draft=1', { ...headers, origin: 'https://elsewhere.invalid' })).statusCode, 404)
  const forged = ready.thumbnail.replace('.3.20.', '.2.20.')
  assert.notEqual(forged, ready.thumbnail)
  assert.equal((await head('thumb', '&draft=1', { cookie, 'x-media-thumbnail': forged })).statusCode, 404)
  assert.equal((await route(asset, { method: 'HEAD', url: mediaImage(pending.id, 'thumb') + '&draft=1' }, headers)).statusCode, 404)
  const late = Date.now() + 301000
  t.mock.method(Date, 'now', () => late)
  assert.equal((await head('thumb', '&draft=1', headers)).statusCode, 404)
  assert.equal(fetch.mock.callCount(), 3)
})
