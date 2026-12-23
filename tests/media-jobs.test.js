import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { env } from 'node:process'
import test, { beforeEach } from 'node:test'
import { changeRow, sourceKey } from '../server/media-access.js'
import { beginUpload, controlUpload, libraryItem, leaseWindow, transferWindow } from '../server/media-jobs.js'
import { job, validJob } from '../server/media-queue.js'
import { AwaitingTransfer, processUpload, retryMediaJob } from '../server/media-worker.js'
import { withScratch, WorkerBusy } from '../server/media-scratch.js'

const owner = randomUUID()
const file = { name: 'clip.mov', type: 'video/quicktime', kind: 'video', size: 4 }
const ago = ms => new Date(Date.now() - ms).toISOString()
function upload(extra = {}) {
  return {
    id: 'upload-' + randomUUID(), name: file.name, kind: file.kind, type: file.type,
    bytes: file.size, status: 'uploading', attempts: 0, version: 1,
    createdAt: ago(0), updatedAt: ago(0), ...extra,
  }
}

beforeEach(async t => {
  const previous = env.TMPDIR
  const dir = await mkdtemp(join(tmpdir(), 'worker-test-'))
  env.TMPDIR = dir
  t.after(async () => {
    if (previous === undefined) delete env.TMPDIR
    else env.TMPDIR = previous
    await rm(dir, { recursive: true, force: true })
  })
  // Select the SDK's local broker transport so no OIDC lookup is needed.
  delete env.VERCEL_DEPLOYMENT_ID
  Object.assign(env, {
    NODE_ENV: 'development', VERCEL_CLI_VERSION: '59.26.0', VERCEL_REGION: 'iad1',
    VERCEL_QUEUE_BASE_URL: 'https://queue.invalid', VERCEL_QUEUE_TOKEN: 'example',
    VERCEL_ENV: 'preview', MEDIA_REHEARSAL: '1', BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_review_example',
    SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_example',
  })
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network request') })
})

test('worker rejects altered, malformed and cross-environment messages before looking up an upload', async () => {
  const message = job(owner, upload())
  const deps = { read: () => assert.fail('Read for invalid message') }
  assert.equal(validJob(message), true)
  for (const changed of [
    { owner: randomUUID() }, { id: upload().id }, { id: '../original' },
    { version: 2 }, { version: '1' }, { mac: '0'.repeat(64) }, { mac: '' },
  ]) await processUpload({ ...message, ...changed }, deps)
  await processUpload(null, deps)
  Object.assign(env, { VERCEL_ENV: 'production', MEDIA_REHEARSAL: '' })
  await processUpload(message, deps)
  assert.equal(fetch.mock.callCount(), 0)
})

// Exercise the real control functions and queue SDK against a single fake row.
function controls(row) {
  Object.assign(env, { VERCEL_ENV: 'production', MEDIA_REHEARSAL: '' })
  const state = { row, tasks: [], offline: false }
  fetch.mock.mockImplementation(async (url, options) => {
    const target = new URL(url)
    if (target.origin === env.VERCEL_QUEUE_BASE_URL) {
      const { headers } = options
      const task = JSON.parse(new TextDecoder().decode(options.body))
      state.tasks.push({
        task, queue: target.pathname.split('/').pop(),
        key: headers.get('vqs-idempotency-key'), delay: Number(headers.get('vqs-delay-seconds')),
      })
      return new Response(null, { status: state.offline ? 503 : 202 })
    }
    assert.equal(target.origin, env.SUPABASE_URL)
    const input = JSON.parse(options.body)
    assert.equal(input.p_owner, owner)
    if (target.pathname.endsWith('/dashboard_media_read')) {
      return Response.json(state.row?.id === input.p_id ? [{ asset: state.row }] : [])
    }
    assert.ok(target.pathname.endsWith('/dashboard_media_write'))
    if (state.beforeWrite) state.beforeWrite()
    if ((state.row?.version ?? 0) !== input.p_version) return Response.json('stale')
    state.row = input.p_asset
    return Response.json('saved')
  })
  return state
}

test('start schedules the transfer check, complete queues once and duplicate controls cannot restart a cancel', async () => {
  const state = controls()
  await assert.rejects(beginUpload(owner, { ...file, size: 0 }), { status: 400 })
  assert.equal(fetch.mock.callCount(), 0)
  const { ticket, item } = await beginUpload(owner, file)
  const { id } = item
  assert.equal(ticket.pathname, sourceKey(owner, state.row))
  assert.equal(ticket.contentType, file.type)
  assert.ok(ticket.token && !ticket.token.includes(env.BLOB_READ_WRITE_TOKEN))
  assert.deepEqual(state.tasks, [{ task: job(owner, state.row), queue: 'site-media', key: id + '-1', delay: 45 }])
  for (let i = 0; i < 2; i++) await controlUpload(owner, { id, action: 'complete' })
  assert.equal(state.row.attempts, 1)
  assert.deepEqual(state.tasks[1], { task: job(owner, state.row), queue: 'site-media', key: id + '-2', delay: 0 })
  for (const action of ['cancel', 'cancel', 'complete']) {
    assert.equal((await controlUpload(owner, { id, action })).item.status, 'cancelled')
  }
  await assert.rejects(controlUpload(owner, { id, action: 'retry' }), { status: 409 })
  assert.equal(state.tasks.length, 2)
  assert.equal(state.row.version, 3)
})

test('queue failure before ticket issuance needs a new file, later failures allow three attempts in total', async () => {
  const state = controls()
  state.offline = true
  await assert.rejects(beginUpload(owner, file), { status: 503 })
  assert.equal(state.row.status, 'failed')
  assert.equal(libraryItem(state.row).canRetry, false)
  state.row = upload()
  const id = state.row.id
  for (const action of ['complete', 'retry', 'retry']) {
    await assert.rejects(controlUpload(owner, { id, action }), { status: 503 })
    assert.equal(state.row.status, 'failed')
  }
  assert.equal(state.row.attempts, 3)
  assert.equal(libraryItem(state.row).canRetry, false)
  await assert.rejects(controlUpload(owner, { id, action: 'retry' }), { status: 409 })
  assert.equal(state.tasks.length, 4)
})

test('stale cancellation re-reads the winning completion, and retry of a failed conversion takes a fresh version', async () => {
  const state = controls(upload({ status: 'failed', attempts: 1, version: 3, error: 'Try again' }))
  const id = state.row.id
  await controlUpload(owner, { id, action: 'retry' })
  assert.equal(state.row.attempts, 2)
  assert.equal(state.row.error, '')
  assert.equal(state.tasks[0].task.version, 4)
  state.beforeWrite = () => { state.row = changeRow(state.row, { status: 'ready' }) }
  assert.equal((await controlUpload(owner, { id, action: 'cancel' })).item.status, 'ready')
  assert.equal(state.tasks.length, 1)
})

test('library exposes interrupted transfers and retry windows without private worker fields', () => {
  const expired = upload({ updatedAt: ago(transferWindow + 1000), jobVersion: 3, sizes: { video: 123 } })
  const item = libraryItem(expired)
  assert.equal(item.status, 'failed')
  assert.equal(item.canRetry, false)
  for (const key of ['jobVersion', 'sizes', 'bytes', 'attempts']) assert.ok(!(key in item))
  for (const status of ['queued', 'processing']) {
    const row = upload({ status, updatedAt: ago(leaseWindow + 1000), attempts: 2 })
    assert.equal(libraryItem(row).canRetry, true)
    assert.equal(libraryItem({ ...row, createdAt: ago(86400001) }).canRetry, false)
    assert.equal(libraryItem({ ...row, retryable: false }).canRetry, false)
  }
})

// The worker itself writes and removes its four-byte scratch file. Stand in
// for the converter by streaming the same file into each fake variant.
function worker(row = upload()) {
  const state = { row, conversions: 0, cancelled: 0, writes: [], reads: 0 }
  const deps = {
    async read(user, id) {
      assert.equal(user, owner)
      assert.equal(id, row.id)
      return state.row
    },
    async replace(user, prior, next) {
      assert.equal(user, owner)
      if (state.row.version !== prior.version) return null
      assert.equal(next.version, prior.version + 1)
      state.row = next
      return next
    },
    async get(path, options) {
      state.reads++
      assert.equal(path, sourceKey(owner, row))
      assert.equal(options.access, 'private')
      assert.equal(options.useCache, false)
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(state.data ?? 'test'))
          controller.close()
        },
        cancel() { state.cancelled++ },
      })
      return { blob: { pathname: path, size: row.bytes, contentType: row.type, ...state.metadata }, stream }
    },
    async convert(path) {
      state.conversions++
      return {
        audio: !!state.audio, width: 720, height: 1280, durationSeconds: 4,
        imagePath: path, thumbPath: path, videoPath: path, silentPath: path,
      }
    },
    async put(path, stream, options) {
      state.writes.push({ path, options, contents: await new Response(stream).text() })
    },
  }
  const message = job(owner, row)
  return { state, deps, run: (task = message) => processUpload(task, deps) }
}

test('duplicate deliveries claim once and write private versioned renditions', async () => {
  const { state, run } = worker()
  state.audio = true
  await run()
  await run()
  assert.equal(state.conversions, 1)
  assert.equal(state.reads, 1)
  assert.equal(state.row.status, 'ready')
  assert.equal(state.row.outputVersion, 2)
  assert.equal(state.row.attempts, 1)
  const prefix = 'm2/rehearsal/' + owner + '/' + state.row.id + '/web-2/'
  assert.deepEqual(state.writes.map(entry => entry.path), ['image.jpg', 'thumb.jpg', 'video.mp4', 'silent.mp4'].map(name => prefix + name))
  for (const { options, contents } of state.writes) {
    assert.equal(contents, 'test')
    assert.equal(options.access, 'private')
    assert.equal(options.allowOverwrite, false)
    assert.equal(options.ttlDays, 7)
  }
})

test('a claim lost to another instance closes the stream without converting or writing', async () => {
  const { deps, state, run } = worker()
  deps.replace = async () => null
  await run()
  assert.equal(state.cancelled, 1)
  assert.equal(state.conversions, 0)
  assert.equal(state.writes.length, 0)
})

test('a busy instance defers another video before fetch or claim and leaves it retryable', async () => {
  const first = worker()
  const second = worker()
  const started = Promise.withResolvers()
  const resume = Promise.withResolvers()
  const convert = first.deps.convert
  first.deps.convert = async path => {
    started.resolve(path)
    await resume.promise
    return convert(path)
  }
  const running = first.run()
  try {
    const path = await started.promise
    await assert.rejects(second.run(), error => {
      assert.ok(error instanceof WorkerBusy)
      assert.deepEqual(retryMediaJob(error, { deliveryCount: 20 }), { afterSeconds: 60 })
      return true
    })
    assert.equal(second.state.reads, 0)
    assert.equal(second.state.row.attempts, 0)
    assert.equal(second.state.row.status, 'uploading')
    assert.equal(await readFile(path, 'utf8'), 'test')
  } finally {
    resume.resolve()
    await running
  }
  await second.run()
  assert.equal(first.state.row.status, 'ready')
  assert.equal(second.state.row.status, 'ready')
  assert.equal(second.state.row.attempts, 1)
})

test('simultaneous attempts on an empty slot admit just one worker and release after an error', async () => {
  const release = Promise.withResolvers()
  const blocked = Promise.withResolvers()
  let admitted = 0
  let refused = 0
  const attempt = () => withScratch(async () => {
    admitted++
    await release.promise
    throw new AwaitingTransfer()
  }).catch(error => {
    if (error instanceof WorkerBusy && ++refused === 7) blocked.resolve()
    else if (!(error instanceof WorkerBusy)) assert.ok(error instanceof AwaitingTransfer)
  })
  const attempts = Array.from({ length: 8 }, attempt)
  await blocked.promise
  release.resolve()
  await Promise.all(attempts)
  assert.equal(admitted, 1)
  await withScratch(async dir => assert.deepEqual(await readdir(dir), []))
})

test('recovery after a hard timeout removes only the expired attempt and leaves other media alone', async t => {
  let abandoned
  await withScratch(async dir => { abandoned = dir })
  // Recreate the exact files that would survive a hard kill, under the
  // worker's signed attempt name. Use a fake clock instead of sleeping.
  await mkdir(abandoned, { mode: 0o700 })
  await writeFile(join(abandoned, 'source'), 'unfinished')
  const unrelated = await mkdtemp(join(tmpdir(), 'media-'))
  await writeFile(join(unrelated, 'source'), 'keep')
  await symlink(unrelated, join(abandoned, 'web'))
  const start = Date.now()
  const clock = t.mock.method(Date, 'now', () => start + 800_000)
  await assert.rejects(withScratch(assert.fail), WorkerBusy)
  assert.equal(await readFile(join(abandoned, 'source'), 'utf8'), 'unfinished')
  clock.mock.mockImplementation(() => start + leaseWindow + 1)
  await withScratch(async dir => {
    assert.notEqual(dir, abandoned)
    await assert.rejects(readdir(abandoned), { code: 'ENOENT' })
  })
  assert.equal(await readFile(join(unrelated, 'source'), 'utf8'), 'keep')
  assert.deepEqual(await readdir(dirname(abandoned)), [])
})

test('recovery refuses unknown directories, forged markers and symlinks in either position', async t => {
  let abandoned
  await withScratch(async dir => { abandoned = dir })
  const slot = dirname(abandoned)
  const target = await mkdtemp(join(tmpdir(), 'keep-'))
  await writeFile(join(target, 'source'), 'keep')
  const now = Date.now() + leaseWindow + 1
  t.mock.method(Date, 'now', () => now)
  for (const child of [join(slot, 'other'), abandoned.slice(0, -1) + (abandoned.endsWith('0') ? '1' : '0')]) {
    await mkdir(child, { mode: 0o700 })
    await writeFile(join(child, 'source'), 'keep')
    await assert.rejects(withScratch(assert.fail), WorkerBusy)
    assert.equal(await readFile(join(child, 'source'), 'utf8'), 'keep')
    await rm(child, { recursive: true })
  }
  await symlink(target, abandoned)
  await assert.rejects(withScratch(assert.fail), WorkerBusy)
  assert.equal(await readFile(join(abandoned, 'source'), 'utf8'), 'keep')
  await rm(slot, { recursive: true })
  await symlink(target, slot)
  await assert.rejects(withScratch(assert.fail), WorkerBusy)
  assert.equal(await readFile(join(slot, 'source'), 'utf8'), 'keep')
})

test('only the original job may reclaim an expired lease and it cannot exceed three attempts', async () => {
  const row = upload({ status: 'processing', version: 4, jobVersion: 2, attempts: 2 })
  const { state, run } = worker(row)
  const message = job(owner, { ...row, version: 2 })
  await run(message)
  state.row.updatedAt = ago(leaseWindow + 1)
  await run(job(owner, { ...row, version: 1 }))
  assert.equal(state.reads, 0)
  const exhausted = worker({ ...row, attempts: 3 })
  await exhausted.run(message)
  assert.equal(exhausted.state.row.status, 'failed')
  assert.equal(exhausted.state.row.retryable, false)
  assert.equal(exhausted.state.reads, 0)
  await run(message)
  assert.equal(state.row.status, 'ready')
  assert.equal(state.row.attempts, 3)
  assert.equal(state.row.outputVersion, 5)
  assert.equal(state.writes.length, 3)
  assert.equal(state.row.sizes.silent, state.row.sizes.video)
})

test('missing original waits during the transfer window and then becomes a terminal failure', async () => {
  const { deps, state, run } = worker()
  deps.get = async () => null
  await assert.rejects(run(), AwaitingTransfer)
  assert.equal(state.row.status, 'uploading')
  state.row.createdAt = ago(transferWindow + 1)
  await run()
  assert.equal(state.row.status, 'failed')
  assert.equal(state.row.retryable, false)
  assert.equal(state.conversions, 0)
})

test('worker rejects mismatched source metadata and closes the stream on claim failures', async () => {
  for (const metadata of [{ size: 2 }, { pathname: 'other/original' }, { contentType: 'image/jpeg' }]) {
    const { state, run } = worker()
    state.metadata = metadata
    await run()
    assert.equal(state.row.retryable, false)
    assert.equal(state.cancelled, 1)
    assert.equal(state.conversions, 0)
  }
  const { state, deps, run } = worker()
  deps.replace = async () => { throw new Error('Storage unavailable') }
  await assert.rejects(run(), /Storage unavailable/)
  assert.equal(state.cancelled, 1)
})

test('cancellation during conversion or storage cannot be overwritten by a late completion', async () => {
  for (const stage of ['convert', 'put']) {
    const { deps, state, run } = worker()
    const original = deps[stage]
    deps[stage] = async (...args) => {
      const result = await original(...args)
      if (state.row.status !== 'cancelled') state.row = changeRow(state.row, { status: 'cancelled' })
      return result
    }
    await run()
    await run()
    assert.equal(state.row.status, 'cancelled')
    assert.equal(state.row.outputVersion, undefined)
    assert.equal(state.conversions, 1)
    if (stage === 'convert') assert.equal(state.writes.length, 0)
  }
})

test('short reads and transient conversion or storage failures allow retry, invalid formats do not', async () => {
  for (const stage of ['transfer', 'conversion', 'storage', 'invalid']) {
    const { state, deps, run } = worker()
    if (stage === 'transfer') state.data = 'x'
    if (stage === 'conversion' || stage === 'invalid') {
      deps.convert = async () => { throw new Error(stage === 'invalid' ? 'Unsupported private-format' : 'private-path') }
    }
    if (stage === 'storage') {
      const put = deps.put
      deps.put = async (...args) => { await put(...args); throw new Error('private-path') }
    }
    await run()
    assert.equal(state.row.status, 'failed')
    assert.equal(libraryItem(state.row).canRetry, stage !== 'invalid')
    assert.doesNotMatch(state.row.error, /private-/)
    assert.equal(state.row.outputVersion, undefined)
    if (stage === 'transfer') assert.equal(state.conversions, 0)
  }
})

test('one short private read recovers on the same ticket, but a changed source cannot be decoded', async () => {
  for (const changed of [false, true]) {
    const { state, deps, run } = worker()
    const get = deps.get
    deps.get = async (path, options) => {
      assert.equal(options.headers['Accept-Encoding'], 'identity')
      state.data = state.reads === 0 ? 'x' : 'test'
      if (changed && state.reads) state.metadata = { pathname: 'other' }
      return get(path, options)
    }
    await run()
    assert.equal(state.reads, 2)
    assert.equal(state.conversions, changed ? 0 : 1)
    assert.equal(state.row.status, changed ? 'failed' : 'ready')
    assert.equal(state.row.attempts, 1)
  }
})
