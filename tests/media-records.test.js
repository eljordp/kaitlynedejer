import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { env } from 'node:process'
import test, { beforeEach } from 'node:test'
import { findRecord, listRecords, replaceRecord, reserveRecord } from '../server/media-records.js'

const owner = randomUUID()
const other = randomUUID()
const hour = 3600000
const path = 'm2/rehearsal/' + owner + '/records.json'
const config = {
  VERCEL_ENV: 'preview', MEDIA_REHEARSAL: '1', EDITOR_REHEARSAL: '1',
  BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_rehearsal_example',
  SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_example',
}

function upload(extra = {}) {
  const now = new Date(Date.now()).toISOString()
  return {
    id: 'upload-' + randomUUID(), kind: 'video', name: 'clip.mp4', type: 'video/mp4',
    bytes: 1234, status: 'uploading', version: 1, createdAt: now, updatedAt: now, ...extra,
  }
}

function next(row, status) {
  return { ...row, status, updatedAt: new Date(Date.now()).toISOString(), version: row.version + 1 }
}

beforeEach(t => {
  Object.assign(env, config)
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network request') })
})

// Use the installed SDK against an in-memory origin, including its actual
// conditional write headers and conflict handling. Never contact a live store.
function preview() {
  const blobs = new Map()
  let revision = 0
  fetch.mock.mockImplementation(async (input, options) => {
    const url = new URL(input)
    const headers = new Headers(options.headers)
    assert.equal(headers.get('authorization'), 'Bearer ' + config.BLOB_READ_WRITE_TOKEN)
    if (options.method === 'GET') {
      assert.equal(headers.get('accept-encoding'), 'identity')
      assert.equal(url.hostname, 'rehearsal.private.blob.vercel-storage.com')
      assert.equal(url.searchParams.get('cache'), '0')
      const blob = blobs.get(url.pathname.slice(1))
      if (!blob) return new Response(null, { status: 404 })
      return Response.json(blob.entries, { headers: { etag: blob.etag } })
    }
    assert.equal(options.method, 'PUT')
    assert.equal(headers.get('x-vercel-blob-access'), 'private')
    assert.equal(headers.get('x-add-random-suffix'), '0')
    assert.equal(headers.get('x-ttl-days'), '7')
    const key = url.searchParams.get('pathname')
    assert.ok([path, 'm2/rehearsal/' + other + '/records.json'].includes(key))
    const prior = blobs.get(key)
    const match = headers.get('x-if-match')
    assert.equal(headers.get('x-allow-overwrite'), match ? '1' : '0')
    if (!match && prior) {
      return Response.json({ error: { code: 'bad_request', message: 'Already exists' } }, { status: 409 })
    }
    if (match && match !== prior?.etag) {
      return Response.json({ error: { code: 'precondition_failed' } }, { status: 412 })
    }
    const etag = '"' + ++revision + '"'
    blobs.set(key, { etag, entries: JSON.parse(options.body) })
    return Response.json({ pathname: key, etag })
  })
  return blobs
}

test('rehearsal needs explicit preview access and never falls through to a configured database', async () => {
  const row = upload()
  for (const override of [
    { MEDIA_REHEARSAL: '' }, { BLOB_READ_WRITE_TOKEN: '' },
    { VERCEL_ENV: 'development' }, { VERCEL_ENV: 'production' },
  ]) {
    Object.assign(env, config, override)
    await assert.rejects(listRecords(owner), { status: 503 })
    await assert.rejects(reserveRecord(owner, row), { status: 503 })
    await assert.rejects(findRecord(owner, row.id), { status: 503 })
    await assert.rejects(replaceRecord(owner, row, next(row, 'queued')), { status: 503 })
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('invalid owner, ID, version, or reservation fields fail before a storage request', async () => {
  const row = upload()
  for (const value of ['../x', owner + '/', [owner], null, '']) {
    await assert.rejects(listRecords(value), { status: 401 })
    await assert.rejects(findRecord(owner, value), { status: 400 })
    await assert.rejects(reserveRecord(owner, { ...row, id: value }), { status: 400 })
  }
  for (const changes of [{ bytes: -1 }, { owner_id: owner }, { version: 2 }, { status: 'ready' }]) {
    await assert.rejects(reserveRecord(owner, { ...row, ...changes }))
  }
  for (const changes of [{ id: upload().id }, { bytes: 1 }, { version: 1 }, { version: 3 }]) {
    await assert.rejects(replaceRecord(owner, row, { ...next(row, 'queued'), ...changes }))
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('concurrent reservations survive first creation and one CAS wins on the same record', async () => {
  preview()
  const earlier = upload({ createdAt: new Date(Date.now() - 1000).toISOString() })
  const later = upload()
  await Promise.all([reserveRecord(owner, earlier), reserveRecord(owner, later)])
  assert.deepEqual(await listRecords(owner), [later, earlier])
  await assert.rejects(reserveRecord(owner, earlier), { status: 409 })
  const results = await Promise.all(['queued', 'cancelled'].map(status =>
    replaceRecord(owner, earlier, next(earlier, status))))
  assert.equal(results.filter(Boolean).length, 1)
  assert.deepEqual(await findRecord(owner, earlier.id), results.find(Boolean))
  assert.deepEqual(await findRecord(owner, later.id), later)
  assert.deepEqual(await listRecords(other), [])
  assert.equal(await findRecord(other, later.id), null)
  assert.equal(await replaceRecord(other, later, next(later, 'failed')), null)
  assert.deepEqual(await findRecord(owner, later.id), later)
})

test('a missing ETag or corrupt snapshot can never cause an unconditional overwrite', async () => {
  const blobs = preview()
  const row = await reserveRecord(owner, upload())
  const blob = blobs.get(path)
  blob.etag = ''
  await assert.rejects(reserveRecord(owner, upload()), /Invalid media snapshot/)
  blob.etag = '"2"'
  blob.entries = [{}]
  await assert.rejects(replaceRecord(owner, row, next(row, 'cancelled')), /Invalid media snapshot/)
  assert.equal(fetch.mock.calls.filter(call => call.arguments[1].method === 'PUT').length, 1)
})

test('four active slots are atomic across tabs and expire without erasing a reservation', async t => {
  preview()
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => reserveRecord(owner, upload())))
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 4)
  assert.equal(results.find(result => result.status === 'rejected').reason.status, 429)
  const [a, b] = await listRecords(owner)
  await replaceRecord(owner, a, next(a, 'queued'))
  now += hour / 4
  await reserveRecord(owner, upload())
  await assert.rejects(reserveRecord(owner, upload()), /four current uploads/)
  now += hour / 4
  await Promise.all(Array.from({ length: 3 }, () => reserveRecord(owner, upload())))
  await assert.rejects(replaceRecord(owner, b, next(b, 'queued')), /four current uploads/)
  now += hour / 4
  assert.ok(await replaceRecord(owner, b, next(b, 'queued')))
  assert.equal((await listRecords(owner)).length, 8)
})

test('cancellations and failures count toward both rolling limits until 24 hours elapse', async t => {
  preview()
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  for (let i = 0; i < 4; i++) {
    const row = await reserveRecord(owner, upload({ bytes: 250000000 }))
    await replaceRecord(owner, row, next(row, 'cancelled'))
  }
  await assert.rejects(reserveRecord(owner, upload({ bytes: 1 })), /24-hour/)
  now += 24 * hour
  for (let i = 0; i < 40; i++) {
    const row = await reserveRecord(owner, upload())
    await replaceRecord(owner, row, next(row, 'failed'))
  }
  await assert.rejects(reserveRecord(owner, upload()), /24-hour/)
  assert.ok(await reserveRecord(other, upload()))
  now += 24 * hour
  assert.deepEqual(await listRecords(owner), [])
  assert.ok(await reserveRecord(owner, upload()))
})

test('library capacity includes active reservations and protects older ready assets', async () => {
  const blobs = preview()
  const old = Date.now() - 48 * hour
  const entries = Array.from({ length: 199 }, () => ({
    started: old, touched: old, row: upload({ status: 'ready', version: 3 }),
  }))
  blobs.set(path, { etag: '"seed"', entries })
  const row = await reserveRecord(owner, upload())
  await assert.rejects(reserveRecord(owner, upload()), /200-file/)
  assert.ok(await replaceRecord(owner, row, next(row, 'ready')))
  await assert.rejects(reserveRecord(owner, upload()), /200-file/)
  assert.equal((await listRecords(owner)).length, 200)
  assert.deepEqual(await findRecord(owner, entries[0].row.id), entries[0].row)
})

test('production uses owner-scoped service-role RPCs and distinguishes conflicts from outages', async () => {
  Object.assign(env, { VERCEL_ENV: 'production', MEDIA_REHEARSAL: '' })
  const row = upload()
  const updated = next(row, 'queued')
  const calls = []
  const responses = [[{ asset: row }], [], 'saved', 'stale', 'unauthorized', 'daily']
  fetch.mock.mockImplementation(async (url, options) => {
    assert.equal(options.headers.apikey, config.SUPABASE_SERVICE_ROLE_KEY)
    assert.equal(options.method, 'POST')
    assert.equal(url.origin, config.SUPABASE_URL)
    calls.push([url.pathname, JSON.parse(options.body)])
    return responses.length ? Response.json(responses.shift()) : new Response(null, { status: 503 })
  })
  assert.deepEqual(await listRecords(owner), [row])
  assert.equal(await findRecord(other, row.id), null)
  assert.deepEqual(await reserveRecord(owner, row), row)
  assert.equal(await replaceRecord(owner, row, updated), null)
  await assert.rejects(reserveRecord(other, row), { status: 401 })
  await assert.rejects(reserveRecord(owner, row), { status: 429 })
  await assert.rejects(replaceRecord(owner, row, updated), /Unable to save/)
  assert.deepEqual(calls.slice(0, 4), [
    ['/rest/v1/rpc/dashboard_media_read', { p_owner: owner, p_id: null }],
    ['/rest/v1/rpc/dashboard_media_read', { p_owner: other, p_id: row.id }],
    ['/rest/v1/rpc/dashboard_media_write', { p_owner: owner, p_version: 0, p_asset: row }],
    ['/rest/v1/rpc/dashboard_media_write', { p_owner: owner, p_version: 1, p_asset: updated }],
  ])
})
