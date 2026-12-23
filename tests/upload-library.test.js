import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { createLibrary } from '../src/dashboard/upload-library.js'

const file = { name: 'class.mov', type: 'video/quicktime', size: 4567 }

function trial(send = async () => {}) {
  const records = new Map()
  const calls = []
  function change(id, status, extra = {}) {
    const row = records.get(id)
    const item = { ...row, id, status, version: (row?.version || 0) + 1, canRetry: false, error: '', ...extra }
    records.set(id, item)
    return { item }
  }
  const actions = {
    list: () => ({ available: true, items: [...records.values()].reverse() }),
    start: ({ name, kind }) => {
      const id = 'upload-' + crypto.randomUUID()
      return { ...change(id, 'uploading', { name, kind }), ticket: { id } }
    },
    cancel: ({ id }) => records.get(id).status === 'ready' ? { item: records.get(id) } : change(id, 'cancelled'),
    complete: ({ id }) => change(id, 'queued'),
    retry: ({ id }) => change(id, 'queued'),
  }
  const library = createLibrary(async request => {
    if (!request) return actions.list()
    calls.push(request)
    return actions[request.action](request)
  }, send)
  const find = key => library.getSnapshot().items.find(item => item.localId === key || item.id === key)
  return { ...library, actions, calls, change, find, records }
}

test('a failed transfer survives polling and retries the original file with a fresh ticket', async () => {
  const sent = []
  const lib = trial(async (source, ticket) => {
    sent.push({ source, ticket })
    if (sent.length === 1) throw new Error('Lost connection')
  })
  const key = lib.add(file, 'video')
  await settle()
  const first = lib.find(key)
  assert.equal(first.status, 'failed')
  assert.equal(lib.records.get(first.id).status, 'cancelled')
  await lib.refresh()
  assert.equal(lib.find(key).error, first.error)
  assert.equal(lib.find(key).status, 'failed')
  assert.equal(lib.find(key).canRetry, true)
  await lib.retry(first.id)
  await settle()
  await lib.refresh()
  assert.equal(sent[1].source, file)
  assert.notEqual(sent[0].ticket.id, sent[1].ticket.id)
  assert.equal(lib.find(key).id, sent[1].ticket.id)
  assert.equal(lib.find(key).status, 'queued')
  assert.equal(lib.find(first.id).canRetry, false)
  assert.equal(lib.getSnapshot().items.filter(item => item.localId === key).length, 1)
})

test('cancel aborts the transfer by local ID, survives refresh and ignores stale progress and success', async () => {
  const first = Promise.withResolvers()
  const attempts = []
  const lib = trial((source, ticket, signal, progress) => {
    attempts.push({ signal, progress })
    progress(22)
    if (attempts.length === 1) return first.promise
  })
  const key = lib.add(file, 'video')
  await settle()
  const id = lib.find(key).id
  await lib.cancel(key)
  assert.equal(attempts[0].signal.aborted, true)
  assert.equal(lib.records.get(id).status, 'cancelled')
  await lib.refresh()
  assert.equal(lib.find(key).canRetry, true)
  await lib.retry(key)
  await settle()
  attempts[0].progress(91)
  first.resolve()
  await settle()
  assert.equal(lib.find(key).status, 'queued')
  assert.equal(lib.find(key).progress, 100)
  assert.deepEqual(lib.calls.filter(call => call.action === 'complete').map(call => call.id), [lib.find(key).id])
})

test('cancel before the ticket arrives retires only that ticket, even after a retry', async () => {
  const ticket = Promise.withResolvers()
  const sent = []
  const lib = trial(async (source, claim) => sent.push(claim.id))
  const start = lib.actions.start
  lib.actions.start = () => ticket.promise
  const key = lib.add(file, 'video')
  await lib.cancel(key)
  lib.actions.start = start
  await lib.retry(key)
  await settle()
  const stale = start({ name: file.name, kind: 'video' })
  ticket.resolve(stale)
  await settle()
  assert.equal(lib.records.get(stale.item.id).status, 'cancelled')
  assert.equal(lib.find(key).status, 'queued')
  assert.deepEqual(sent, [lib.find(key).id])
})

test('a completed server job wins over an ambiguous transfer failure without a duplicate upload', async () => {
  const upload = Promise.withResolvers()
  const lib = trial(() => upload.promise)
  const key = lib.add(file, 'video')
  await settle()
  lib.change(lib.find(key).id, 'ready')
  upload.reject(new Error('Lost response'))
  await settle()
  assert.equal(lib.find(key).status, 'ready')
  assert.equal(lib.find(key).canRetry, false)
  await lib.retry(key)
  assert.equal(lib.calls.filter(call => call.action === 'start').length, 1)
})

test('processing retry targets the original record, stays disabled through polls and ignores a late error', async () => {
  const retry = Promise.withResolvers()
  const lib = trial()
  const key = lib.add(file, 'video')
  await settle()
  const id = lib.find(key).id
  lib.change(id, 'failed', { canRetry: true, error: 'Processing stopped' })
  await lib.refresh()
  lib.actions.retry = () => retry.promise
  const pending = lib.retry(key)
  await lib.refresh()
  assert.equal(lib.find(key).canRetry, false)
  await lib.retry(id)
  assert.deepEqual(lib.calls.filter(call => call.action === 'retry'), [{ action: 'retry', id }])
  lib.change(id, 'ready')
  await lib.refresh()
  retry.reject(new Error('Delayed response'))
  await pending
  assert.equal(lib.find(key).status, 'ready')
  assert.equal(lib.find(key).canRetry, false)
  assert.equal(lib.getSnapshot().error, '')
  assert.equal(lib.calls.filter(call => call.action === 'start').length, 1)
})

test('a missing confirmation and a stale listing cannot roll back a completed upload', async () => {
  const list = Promise.withResolvers()
  const lib = trial()
  lib.actions.complete = () => { throw new Error('No connection') }
  const key = lib.add(file, 'video')
  await settle()
  const id = lib.find(key).id
  await lib.refresh()
  assert.equal(lib.find(key).status, 'queued')
  const old = lib.actions.list()
  lib.actions.list = () => list.promise
  const refresh = lib.refresh()
  lib.change(id, 'ready')
  lib.actions.list = () => ({ available: true, items: [...lib.records.values()] })
  await lib.refresh()
  list.resolve(old)
  await refresh
  assert.equal(lib.find(key).status, 'ready')
})

test('signing out clears pending work and ignores late responses from the previous session', async () => {
  const retry = Promise.withResolvers()
  const lib = trial()
  const key = lib.add(file, 'video')
  await settle()
  lib.change(lib.find(key).id, 'failed', { canRetry: true })
  await lib.refresh()
  lib.actions.retry = () => retry.promise
  const pending = lib.retry(key)
  lib.stop()
  retry.reject(new Error('Old session'))
  await pending
  assert.deepEqual(lib.getSnapshot(), { loading: true, available: false, items: [], error: '' })
})

test('invalid files stay local and cannot be retried without choosing a different file', async () => {
  const lib = trial()
  const key = lib.add(file, 'image')
  await lib.refresh()
  await lib.retry(key)
  assert.equal(lib.find(key).canRetry, false)
  assert.match(lib.find(key).error, /photo/)
  assert.deepEqual(lib.calls, [])
})

test('a rejected conversion retry can be retried again without another upload', async () => {
  const lib = trial()
  const key = lib.add(file, 'video')
  await settle()
  const id = lib.find(key).id
  lib.change(id, 'failed', { canRetry: true })
  await lib.refresh()
  const retry = lib.actions.retry
  lib.actions.retry = () => { throw new Error('Disconnected') }
  await lib.retry(id)
  assert.equal(lib.find(id).canRetry, true)
  assert.ok(lib.getSnapshot().error)
  lib.actions.retry = retry
  await lib.retry(key)
  await lib.refresh()
  assert.equal(lib.find(id).status, 'queued')
  assert.equal(lib.find(id).canRetry, false)
  assert.equal(lib.getSnapshot().error, '')
  assert.deepEqual(lib.calls.map(request => request.action), ['start', 'complete', 'retry', 'retry'])
})

test('a failed remote cancellation leaves the job visible for another attempt', async () => {
  const lib = trial()
  const id = 'upload-' + crypto.randomUUID()
  lib.change(id, 'processing')
  await lib.refresh()
  const cancel = lib.actions.cancel
  lib.actions.cancel = () => { throw new Error('Disconnected') }
  await lib.cancel(id)
  assert.equal(lib.find(id).status, 'processing')
  assert.match(lib.getSnapshot().error, /cancellation/)
  lib.actions.cancel = cancel
  await lib.cancel(id)
  await lib.refresh()
  assert.equal(lib.find(id).status, 'cancelled')
  assert.equal(lib.find(id).canRetry, false)
})

test('a list requested before an upload starts cannot hide a newly completed file', async () => {
  const list = Promise.withResolvers()
  const lib = trial()
  lib.actions.list = () => list.promise
  lib.actions.complete = ({ id }) => lib.change(id, 'ready')
  const pending = lib.refresh()
  const key = lib.add(file, 'video')
  await settle()
  list.resolve({ available: true, items: [] })
  await pending
  assert.equal(lib.find(key).status, 'ready')
})

test('thumbnail loads share bytes and renew expired grants in a single private list request', async t => {
  const ids = ['upload-' + crypto.randomUUID(), 'upload-' + crypto.randomUUID()]
  let lists = 0
  const library = createLibrary(async () => {
    lists++
    return { available: true, items: ids.map(id => ({ id, status: 'ready', thumbnail: 'grant-' + lists })) }
  })
  await library.refresh()
  const request = t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.credentials, 'same-origin')
    assert.equal(opts.cache, 'no-store')
    assert.ok(ids.some(id => url === '/api/asset?id=' + id + '&variant=thumb'))
    if (opts.headers['X-Media-Thumbnail'] === 'grant-1') return new Response(null, { status: 404 })
    return new Response('jpeg', { headers: { 'Content-Type': 'image/jpeg' } })
  })
  const [first, same, other] = await Promise.all([ids[0], ids[0], ids[1]].map(library.thumbnail))
  assert.equal(await first.text(), 'jpeg')
  assert.equal(await other.text(), 'jpeg')
  assert.equal(first, same)
  assert.equal(lists, 2)
  assert.equal(await library.thumbnail(ids[0]), first)
  assert.equal(request.mock.callCount(), 4)
  library.stop()
  assert.equal(await library.thumbnail(ids[0]), null)
})
