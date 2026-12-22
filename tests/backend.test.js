import assert from 'node:assert/strict'
import { env } from 'node:process'
import { Readable } from 'node:stream'
import test, { beforeEach } from 'node:test'
import manage from '../api/manage.js'
import site from '../api/site.js'
import { defaultSettings } from '../src/site-defaults.js'
import { supabaseRequest } from '../server/dashboard.js'
import { validateSettings } from '../server/dashboard-settings.js'

const email = 'owner@example.org'
const id = '44444444-1aa1-4747-8123-888899991111'
const owner = { email, id, email_confirmed_at: '2026-05-01T00:00:00.000Z' }
const token = 'example.access.token'
const signedIn = { cookie: 'other=1; __Host-dashboard=' + token }
const event = {
  id: '44444444-1aa1-4747-8123-888899992222', name: 'Workshop', minutes: 45,
  start: '2029-01-05T16:00:00.000Z', bookingUrl: 'https://example.org/workshop', location: 'Vallejo',
}
const settings = {
  ...defaultSettings, bio: 'First paragraph.\n\nSecond paragraph.', events: [event],
  overrides: { 21: { hidden: true, note: 'Hidden from the schedule' } },
}
const config = {
  RESEND_API_KEY: 'example-email-key', RESEND_FROM: '',
  ADMIN_EMAIL: email, SUPABASE_URL: 'https://example.invalid',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_example', SUPABASE_ANON_KEY: 'sb_publishable_example',
}

// No test reads from or writes to a hosted project.
beforeEach(t => {
  Object.assign(env, config)
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network request') })
})

async function call(method = 'GET', body, headers = {}, handler = manage) {
  const req = body instanceof Readable ? body : { body }
  req.method = method
  req.headers = {
    origin: 'https://example.org', host: 'example.org', 'content-type': 'application/json', ...headers,
  }
  const res = {
    headers: new Headers(),
    setHeader(name, value) { this.headers.set(name, value) },
    end(value) { this.body = JSON.parse(value) },
  }
  await handler(req, res)
  if (handler === site && res.statusCode === 200 && res.body.settings) {
    assert.equal(res.headers.get('Cache-Control'), 'public, max-age=0')
    assert.equal(res.headers.get('Vercel-CDN-Cache-Control'),
      'public, s-maxage=60, stale-while-revalidate=86400, stale-if-error=604800')
    assert.equal(res.headers.has('Set-Cookie'), false)
  } else {
    assert.equal(res.headers.get('Cache-Control'), 'private, no-store')
    assert.equal(res.headers.has('Vercel-CDN-Cache-Control'), false)
  }
  if (res.statusCode >= 400) assert.deepEqual(Object.keys(res.body), ['error'])
  return res
}

test('unconfigured dashboard fails closed and public content can use its bundled defaults', async () => {
  delete env.SUPABASE_SERVICE_ROLE_KEY
  assert.equal((await call()).statusCode, 503)
  assert.deepEqual((await call('GET', null, {}, site)).body, { settings: null })
  assert.equal(fetch.mock.callCount(), 0)
})

test('methods, origins, media types, size limits and JSON are checked before provider requests', async () => {
  const login = { action: 'login', email }
  const unsupported = await call('DELETE')
  assert.equal(unsupported.statusCode, 405)
  assert.equal(unsupported.headers.get('Allow'), 'GET, POST, PUT')
  assert.equal((await call('POST', login, {}, site)).statusCode, 405)
  assert.equal((await call('GET', null, { origin: undefined })).statusCode, 401)
  for (const headers of [
    { origin: undefined }, { origin: 'null' }, { origin: 'http://example.org' },
    { origin: 'https://other.example.org' }, { 'sec-fetch-site': 'cross-site' },
  ]) assert.equal((await call('POST', login, headers)).statusCode, 403)
  assert.equal((await call('POST', login, { 'content-type': 'text/plain' })).statusCode, 415)
  assert.equal((await call('POST', login, { 'content-length': '9000' })).statusCode, 413)
  assert.equal((await call('POST', { ...login, more: '🙂'.repeat(600) })).statusCode, 413)
  assert.equal((await call('PUT', Readable.from(['x'.repeat(524289)]))).statusCode, 413)
  for (const invalid of [null, '[1]', '{bad json', { action: 'reset' }]) {
    assert.equal((await call('POST', invalid)).statusCode, 400)
  }
  assert.equal((await call('POST', { ...login, email: 'another@example.org' })).statusCode, 403)
  assert.equal((await call('POST', { action: 'verify', email, code: '12345' })).statusCode, 400)
  assert.equal(fetch.mock.callCount(), 0)
})

const limitPath = '/rest/v1/rpc/dashboard_try_login'
const allowAttempt = handler => async (url, options) =>
  url.pathname === limitPath ? Response.json(true) : handler(url, options)

test('new and returning owners receive only the code at the configured account, without redirects', async () => {
  const input = { action: 'login', email: ' OWNER@example.org ', to: 'other@example.org', redirect_to: 'https://example.net' }
  for (const type of ['signup', 'magiclink']) {
    fetch.mock.mockImplementation(allowAttempt(async url =>
      url.pathname === '/auth/v1/admin/generate_link'
        ? Response.json({ email, email_otp: '001234', verification_type: type, action_link: 'private link' })
        : Response.json({ id: 'message-id' })))
    const result = await call('POST', Readable.from([JSON.stringify(input)]))
    assert.deepEqual(result.body, { ok: true })
    assert.equal(result.headers.has('Set-Cookie'), false)
    const [limit, generate, send] = fetch.mock.calls.slice(-3).map(item => item.arguments)
    assert.equal(limit[0].pathname, limitPath)
    assert.deepEqual(JSON.parse(limit[1].body), { p_action: 'login' })
    assert.equal(generate[0].href, 'https://example.invalid/auth/v1/admin/generate_link')
    for (const [, options] of [limit, generate]) {
      assert.equal(options.method, 'POST')
      assert.equal(options.headers.apikey, config.SUPABASE_SERVICE_ROLE_KEY)
      assert.equal(options.headers.Authorization, undefined)
      assert.equal(options.redirect, 'error')
    }
    assert.deepEqual(JSON.parse(generate[1].body), { email, type: 'magiclink' })
    assert.equal(send[0], 'https://api.resend.com/emails')
    assert.equal(send[1].method, 'POST')
    assert.equal(send[1].redirect, 'error')
    assert.equal(send[1].headers.Authorization, 'Bearer ' + config.RESEND_API_KEY)
    assert.equal(send[1].headers.apikey, undefined)
    const message = JSON.parse(send[1].body)
    assert.equal(message.from, env.RESEND_FROM || 'Kaitlyn Edejer <onboarding@resend.dev>')
    assert.deepEqual(message.to, [email])
    assert.match(message.text, /001234/)
    assert.doesNotMatch(send[1].body, /private link|example.net|other@example.org/)
    env.RESEND_FROM = 'Website <hello@example.org>'
  }
})

test('both send and verification stop when the durable limit is reached or unavailable', async () => {
  for (const action of ['login', 'verify']) {
    for (const [response, status] of [
      [Response.json(false), 429], [Response.json({}), 503], [new Response('private', { status: 500 }), 503],
    ]) {
      const before = fetch.mock.callCount()
      fetch.mock.mockImplementation(async () => response)
      const result = await call('POST', { action, email, code: '001234' })
      assert.equal(result.statusCode, status)
      assert.equal(fetch.mock.callCount(), before + 1)
      const [url, options] = fetch.mock.calls.at(-1).arguments
      assert.equal(url.pathname, limitPath)
      assert.deepEqual(JSON.parse(options.body), { p_action: action })
    }
  }
})

test('incorrectly addressed codes, provider failures and missing mail credentials fail closed', async () => {
  const input = { action: 'login', email }
  let result = { email: 'other@example.org', email_otp: '123456', verification_type: 'magiclink' }
  fetch.mock.mockImplementation(allowAttempt(async url => url.pathname === '/auth/v1/admin/generate_link'
    ? Response.json(result) : new Response('provider error', { status: 403 })))
  assert.equal((await call('POST', input)).statusCode, 503)
  assert.equal(fetch.mock.callCount(), 2)
  result = { ...result, email }
  const failed = await call('POST', input)
  assert.equal(failed.statusCode, 503)
  assert.doesNotMatch(failed.body.error, /provider error|123456/)
  assert.equal(fetch.mock.callCount(), 5)
  delete env.RESEND_API_KEY
  assert.equal((await call('POST', input)).statusCode, 503)
  assert.equal(fetch.mock.callCount(), 5)
})

test('verification requires a confirmed email, pinned UUID and a valid session before issuing a private cookie', async () => {
  const input = { action: 'verify', email, code: '00123456' }
  const session = { user: owner, access_token: token, expires_in: 3600, refresh_token: 'private' }
  for (const user of [
    { ...owner, id: '' }, { ...owner, email: 'different@example.org' }, { ...owner, email_confirmed_at: null },
  ]) {
    fetch.mock.mockImplementation(allowAttempt(async () => Response.json({ ...session, user })))
    const rejected = await call('POST', input)
    assert.equal(rejected.statusCode, 401)
    assert.equal(rejected.headers.has('set-cookie'), false)
  }
  let pin = []
  fetch.mock.mockImplementation(allowAttempt(async url =>
    Response.json(url.pathname === '/auth/v1/verify' ? session : pin)))
  assert.equal((await call('POST', input)).statusCode, 401)
  pin = [{ owner_id: id }]
  const verified = await call('POST', input)
  assert.deepEqual(verified.body, { ok: true })
  const cookie = verified.headers.get('set-cookie')
  assert.match(cookie, /^__Host-dashboard=example\.access\.token;/)
  for (const flag of ['Max-Age=2700', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) {
    assert.ok(cookie.includes(flag))
  }
  const [verify, update] = fetch.mock.calls.slice(-2).map(item => item.arguments)
  assert.deepEqual(JSON.parse(verify[1].body), { email, token: '00123456', type: 'email' })
  assert.equal(update[0].searchParams.get('or'), '(owner_id.is.null,owner_id.eq.' + id + ')')
  assert.equal(update[1].headers.apikey, config.SUPABASE_SERVICE_ROLE_KEY)
  assert.deepEqual(JSON.parse(update[1].body), { owner_id: id })
  fetch.mock.mockImplementation(allowAttempt(async () => new Response('sensitive error', { status: 429 })))
  assert.equal((await call('POST', input)).statusCode, 429)
})

test('logout expires the browser cookie and signs out only the current Auth session', async () => {
  fetch.mock.mockImplementation(async () => new Response(null, { status: 204 }))
  const result = await call('POST', { action: 'logout' }, signedIn)
  assert.deepEqual(result.body, { ok: true })
  assert.match(result.headers.get('Set-Cookie'), /^__Host-dashboard=; Path=\/; Max-Age=0;/)
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(url.href, 'https://example.invalid/auth/v1/logout?scope=local')
  assert.equal(options.headers.Authorization, 'Bearer ' + token)
})

test('stale tokens and a changed account never reach the inbox', async () => {
  fetch.mock.mockImplementation(async () => new Response('private reason', { status: 403 }))
  assert.equal((await call('GET', null, signedIn)).statusCode, 401)
  fetch.mock.mockImplementation(async url =>
    Response.json(url.pathname === '/auth/v1/user' ? owner : []))
  assert.equal((await call('GET', null, signedIn)).statusCode, 401)
  assert.equal(fetch.mock.callCount(), 3)
  assert.equal(fetch.mock.calls[2].arguments[0].searchParams.get('owner_id'), 'eq.' + id)
})

test('raw studio dates, saved settings and the latest inquiries stay separate, even on studio failure', async () => {
  const inquiry = { id, person: 'Reader', details: 'Inquiry' }
  const results = Array.from({ length: 101 }, (_, index) => ({
    id: index + 1, name: 'Sculpt', location: { id: 48717 }, instructors: [{ id: 6139 }],
    start_datetime: new Date(Date.now() + 3600000 + index * 60000).toISOString(), class_type: { duration: 50 },
  }))
  let available = true
  fetch.mock.mockImplementation(async url => {
    if (url.pathname === '/auth/v1/user') return Response.json(owner)
    if (url.pathname === '/rest/v1/site_settings') return Response.json([{ settings, revision: 3 }])
    if (url.pathname === '/rest/v1/inquiries') return Response.json([inquiry])
    if (!available) throw new Error('Studio offline')
    return Response.json({ results })
  })
  const loaded = await call('GET', null, signedIn)
  assert.equal(loaded.statusCode, 200)
  assert.equal(loaded.body.studioAvailable, true)
  assert.equal(loaded.body.classes.length, 101)
  assert.equal(loaded.body.classes[20].id, '21')
  assert.equal(fetch.mock.calls[0].arguments[1].headers.Authorization, 'Bearer ' + token)
  const [inboxUrl] = fetch.mock.calls.find(item => item.arguments[0].pathname === '/rest/v1/inquiries').arguments
  assert.equal(inboxUrl.searchParams.get('select'), 'id,created_at,person,brand,email,service,details,timeline,budget')
  assert.equal(inboxUrl.searchParams.get('order'), 'created_at.desc')
  available = false
  assert.deepEqual((await call('GET', null, signedIn)).body, {
    email, settings, revision: 3, inquiries: [inquiry], classes: [], studioAvailable: false,
    schemaVersion: 2, hasDraft: false, canRestore: false, missing: ['mat', 'pink'],
  })
})

test('atomic compare-and-save handles competing edits without overwriting the newer version', async () => {
  let revision = 0
  fetch.mock.mockImplementation(async url => {
    if (url.pathname === '/auth/v1/user') return Response.json(owner)
    if (!url.searchParams.has('revision')) return Response.json([{ settings: null, revision: 0 }])
    if (url.searchParams.get('revision') !== 'eq.' + revision) return Response.json([])
    return Response.json([{ revision: ++revision }])
  })
  const save = () => call('PUT', { action: 'publish', schemaVersion: 2, revision: 0, settings }, signedIn)
  const results = await Promise.all([save(), save()])
  assert.deepEqual(results.map(item => item.statusCode).sort(), [200, 409])
  assert.deepEqual(results.find(item => item.statusCode === 200).body, { settings, revision: 1, schemaVersion: 2, hasDraft: false, canRestore: true })
  const [url, options] = fetch.mock.calls.find(item => item.arguments[1].method === 'PATCH').arguments
  assert.equal(url.searchParams.get('owner_id'), 'eq.' + id)
  assert.equal(url.searchParams.get('revision'), 'eq.0')
  assert.deepEqual(JSON.parse(options.body), {
    settings: { ...settings, schemaVersion: 2, history: { previous: defaultSettings, draft: null } }, revision: 1,
  })
  assert.equal((await call('PUT', { revision: '0', settings }, signedIn)).statusCode, 400)
})

test('validation bounds all fields, rejects dangerous URLs and preserves bio paragraphs', () => {
  assert.deepEqual(validateSettings(settings), settings)
  const link = settings.socials[0]
  const invalidEvent = [
    { name: ' ' }, { name: 'x'.repeat(101) }, { minutes: 4 }, { minutes: 481 }, { minutes: 6.5 },
    { id: '21' }, { start: '2027-02-30T16:00:00Z' }, { start: '2027-02-01T16:00' },
    { location: 'x'.repeat(121) }, { bookingUrl: 'http://example.org/' },
  ]
  for (const patch of [
    { intro: '' }, { intro: 'x'.repeat(261) }, { bio: 'x'.repeat(1501) }, { bio: '\0' },
    { socials: [{ ...link, label: 'x'.repeat(61) }] }, { shops: Array(16).fill(link) },
    ...['https://x:y@example.org/', 'javascript:x', 'https://example.org/' + 'x'.repeat(1000)]
      .map(url => ({ shops: [{ ...link, url }] })),
    { events: Array(51).fill(event) }, { events: [event, event] },
    ...invalidEvent.map(change => ({ events: [{ ...event, ...change }] })),
    { overrides: { 21: { hidden: 'true', note: '' } } },
    { overrides: { 21: { hidden: false, note: 'x'.repeat(181) } } },
    { overrides: JSON.parse('{"__proto__":{"hidden":true,"note":"test"}}') },
  ]) assert.throws(() => validateSettings({ ...settings, ...patch }), { status: 400 })
})

test('public reads return only validated profile fields and never disclose class changes or owner data', async () => {
  const read = () => call('GET', null, {}, site)
  const { intro, bio, socials, shops } = settings
  fetch.mock.mockImplementation(async () => Response.json([{ settings: null, revision: 0 }]))
  assert.equal((await read()).body.settings.bio, defaultSettings.bio)
  fetch.mock.mockImplementation(async () => Response.json([{
    settings: { ...settings, secret: 'private', shops: [{ ...shops[0], secret: 'private' }] },
    owner_id: id, revision: 1,
  }]))
  assert.deepEqual((await read()).body, { settings: { intro, bio, socials, content: settings.content, shops: [shops[0]] } })
  fetch.mock.mockImplementation(async () => Response.json([{ settings: { ...settings, socials: [{}] }, revision: 1 }]))
  assert.equal((await read()).statusCode, 503)
  fetch.mock.mockImplementation(async () => new Response('private', { status: 500 }))
  const failure = await read()
  assert.equal(failure.statusCode, 503)
  assert.doesNotMatch(failure.body.error, /private/)
})

test('only approved Supabase endpoints receive credentials, including legacy service role JWTs', async () => {
  await assert.rejects(supabaseRequest('https://other.invalid/rest/v1/inquiries', { serviceRole: true }))
  assert.equal(fetch.mock.callCount(), 0)
  env.SUPABASE_SERVICE_ROLE_KEY = 'example.legacy.jwt'
  fetch.mock.mockImplementation(async () => new Response(null, { status: 409 }))
  const response = await supabaseRequest('/rest/v1/inquiries', { serviceRole: true, method: 'POST', body: {} })
  assert.equal(response.status, 409)
  assert.equal(fetch.mock.calls[0].arguments[1].headers.Authorization, 'Bearer example.legacy.jwt')
})

test('an owner can preview edits privately, discard, publish and undo a legacy row without leaking history', async () => {
  const legacy = { ...settings, shops: [], socials: [], overrides: {
    ...settings.overrides, 'pink-81': { hidden: true, note: 'Keep private' },
  } }
  delete legacy.content
  let row = { revision: 19, settings: legacy }
  fetch.mock.mockImplementation(async (url, opts) => {
    if (url.pathname === '/auth/v1/user') return Response.json(owner)
    if (url.pathname !== '/rest/v1/site_settings') throw new Error('Unexpected request')
    if (opts.method === 'PATCH') {
      assert.equal(url.searchParams.get('revision'), 'eq.' + row.revision)
      assert.equal(url.searchParams.get('owner_id'), 'eq.' + id)
      row = JSON.parse(opts.body)
    }
    return Response.json([row])
  })
  const read = async () => (await call('GET', null, {}, site)).body.settings
  const original = await read()
  const edited = structuredClone({ ...legacy, content: defaultSettings.content, intro: 'New introduction' })
  edited.content.hero.photos[0].image = 'gallery-1'
  edited.events[0].name = 'Draft event'
  const edit = (action, fields) => call('PUT', {
    action, schemaVersion: 2, revision: row.revision, settings: fields,
  }, signedIn)
  assert.deepEqual(original.shops, [])
  assert.equal((await call('PUT', { revision: row.revision, settings }, signedIn)).statusCode, 409)
  assert.equal((await edit('restore')).statusCode, 400)
  assert.equal((await edit('draft', edited)).body.hasDraft, true)
  assert.deepEqual(await read(), original)
  assert.deepEqual(row.settings.events, legacy.events)
  assert.deepEqual((await edit('discard')).body.settings, { ...legacy, content: defaultSettings.content })
  assert.equal((await edit('publish', edited)).body.canRestore, true)
  const live = await read()
  assert.equal(live.content.hero.photos[0].image, 'gallery-1')
  assert.equal(live.intro, edited.intro)
  assert.doesNotMatch(JSON.stringify(live), /Draft event|Keep private|history|owner_id|overrides/)
  await edit('draft', settings)
  assert.equal((await edit('restore')).statusCode, 400)
  assert.deepEqual(await read(), live)
  await edit('discard')
  assert.deepEqual((await edit('restore')).body.settings, { ...legacy, content: defaultSettings.content })
  assert.deepEqual(await read(), original)
  assert.deepEqual(row.settings.overrides, legacy.overrides)
  assert.deepEqual(row.settings.events, legacy.events)
  await edit('restore')
  assert.deepEqual(await read(), live)
})

test('a preview deployment ignores inherited account credentials on every dashboard operation', async t => {
  const before = env.VERCEL_ENV
  t.after(() => { if (before === undefined) delete env.VERCEL_ENV
    else env.VERCEL_ENV = before })
  env.VERCEL_ENV = 'preview'
  assert.equal((await call('GET', null, signedIn)).statusCode, 503)
  assert.equal((await call('POST', { action: 'login', email })).statusCode, 503)
  assert.equal((await call('PUT', { action: 'publish', settings, schemaVersion: 2, revision: 0 }, signedIn)).statusCode, 503)
  assert.deepEqual((await call('GET', null, {}, site)).body, { settings: null })
  assert.equal(fetch.mock.callCount(), 0)
})
