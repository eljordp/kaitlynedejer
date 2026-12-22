import assert from 'node:assert/strict'
import { env } from 'node:process'
import test, { beforeEach } from 'node:test'
import inquiries from '../api/inquiries.js'
import { defaultSettings } from '../src/site-defaults.js'
import { inbox, services } from '../src/content.js'

const input = {
  person: ' Pat ', brand: 'Example Brand', email: 'pat+work@example.org', service: 'ugc',
  details: 'Launch\nvideo', timeline: 'In March', budget: '', website: '',
  requestKey: '24b8695e-a4f7-448b-8bb2-3436ee569000',
}

beforeEach(t => {
  Object.assign(env, {
    SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_example',
    RESEND_API_KEY: 'example-mail', RESEND_FROM: '', ADMIN_EMAIL: inbox,
  })
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network request') })
})

async function call(method = 'POST', body = input, headers = {}) {
  const req = {
    method, body,
    headers: {
      origin: 'https://example.org', host: 'example.org', 'content-type': 'application/json',
      'x-vercel-forwarded-for': '192.0.2.1', ...headers,
    },
  }
  const res = {
    headers: new Headers(),
    setHeader(name, value) { this.headers.set(name, value) },
    end(value) { this.body = JSON.parse(value) },
  }
  await inquiries(req, res)
  assert.match(res.headers.get('cache-control'), /no-store/)
  if (res.statusCode >= 400) assert.deepEqual(Object.keys(res.body), ['error'])
  return res
}

function provider(deliver = async () => Response.json({ id: 'example-id' }), settings = null) {
  fetch.mock.mockImplementation(async url => {
    if (url.pathname === '/rest/v1/site_settings') return Response.json([{ settings, revision: settings ? 1 : 0 }])
    if (url.pathname === '/rest/v1/rpc/dashboard_save_inquiry') return Response.json('new')
    if (url.pathname === '/rest/v1/inquiries') return new Response(null, { status: 204 })
    return deliver()
  })
}

test('inquiry availability reflects sender restrictions without exposing configuration or making requests', async () => {
  const get = async () => (await call('GET')).body
  assert.deepEqual(await get(), { enabled: true, sponsored: false })
  assert.equal((await call('POST', { ...input, service: 'sponsored' })).statusCode, 503)
  env.RESEND_FROM = 'Test <onboarding@resend.dev>'
  assert.deepEqual(await get(), { enabled: true, sponsored: false })
  env.ADMIN_EMAIL = 'different@example.org'
  assert.deepEqual(await get(), { enabled: false, sponsored: false })
  assert.equal((await call()).statusCode, 503)
  env.RESEND_FROM = 'Website <contact@example.org>'
  assert.deepEqual(await get(), { enabled: true, sponsored: true })
  delete env.SUPABASE_URL
  assert.deepEqual(await get(), { enabled: false, sponsored: false })
  env.SUPABASE_URL = 'https://example.invalid'
  delete env.RESEND_API_KEY
  assert.deepEqual(await get(), { enabled: false, sponsored: false })
  assert.equal(fetch.mock.callCount(), 0)
})

test('only same-origin JSON submissions with a valid service, UUID, bounded fields and a single mailbox are accepted', async () => {
  assert.equal((await call('DELETE')).statusCode, 405)
  assert.equal((await call('POST', input, { origin: 'https://elsewhere.example' })).statusCode, 403)
  assert.equal((await call('POST', input, { 'content-type': 'text/plain' })).statusCode, 415)
  assert.equal((await call('POST', { ...input, more: 'x'.repeat(16000) })).statusCode, 413)
  for (const patch of [
    { website: 'spam' }, { requestKey: 'invalid' }, { service: 'unknown' }, { service: 0 },
    { person: '' }, { brand: '  ' }, { details: '' }, { details: '\0' }, { person: null },
    { timeline: {} }, { brand: 'Foo\r\nBcc: a@example.org' }, { budget: ['200'] },
    ...['test', 'a@example.org,b@example.org', 'a@example.org\n', 'a\r\nb@example.org',
      'Pat <test@example.org>', 'a..b@example.org', 'abc@ex ample.org', 'a@-x.org', 'a'.repeat(65) + '@x.org']
      .map(email => ({ email })),
    ...Object.entries({ person: 64, brand: 80, email: 254, details: 600, timeline: 70, budget: 60 })
      .map(([key, max]) => ({ [key]: 'x'.repeat(max + 1) })),
  ]) assert.equal((await call('POST', { ...input, ...patch })).statusCode, 400)
  assert.equal(fetch.mock.callCount(), 0)
})

test('store first, then send the approved plain text brief with a reply address and the same request key', async () => {
  provider()
  const spoof = { to: 'other@example.org', reply_to: 'other@example.org', delivery: 'sent', html: 'unsafe' }
  assert.deepEqual((await call('POST', { ...input, ...spoof })).body, { saved: true, notified: true })
  assert.equal(fetch.mock.callCount(), 4)
  const [profile, save, email, record] = fetch.mock.calls.map(item => item.arguments)
  assert.equal(profile[0].pathname, '/rest/v1/site_settings')
  assert.equal(save[0].pathname, '/rest/v1/rpc/dashboard_save_inquiry')
  assert.equal(save[1].headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY)
  assert.equal(save[1].method, 'POST')
  const { p_key, p_client, p_fields } = JSON.parse(save[1].body)
  assert.equal(p_key, input.requestKey)
  assert.match(p_client, /^[a-f0-9]{64}$/)
  assert.doesNotMatch(save[1].body, /192\.0\.2\.1/)
  assert.deepEqual(p_fields, {
    person: 'Pat', brand: input.brand, email: input.email, service: services[0].title,
    details: input.details, timeline: input.timeline, budget: input.budget,
  })
  assert.equal(email[0], 'https://api.resend.com/emails')
  assert.equal(email[1].headers.Authorization, 'Bearer ' + env.RESEND_API_KEY)
  assert.equal(email[1].headers.apikey, undefined)
  assert.equal(email[1].headers['Idempotency-Key'], 'website-inquiry/' + input.requestKey)
  assert.equal(email[1].redirect, 'error')
  const message = JSON.parse(email[1].body)
  assert.deepEqual(message.to, [inbox])
  assert.equal(message.from, 'Kaitlyn Edejer <onboarding@resend.dev>')
  assert.equal(message.reply_to, input.email)
  assert.ok(message.text.includes(input.details))
  assert.ok(message.text.includes(input.timeline))
  assert.doesNotMatch(email[1].body, /other@example.org|unsafe|html/)
  assert.equal(record[0].searchParams.get('request_key'), 'eq.' + input.requestKey)
  assert.equal(record[0].searchParams.get('delivery'), 'eq.pending')
  assert.equal(record[1].method, 'PATCH')
  assert.deepEqual(JSON.parse(record[1].body), { delivery: 'sent' })
})

test('a configured custom sender routes each service strictly by the server-side service list', async () => {
  env.RESEND_FROM = 'Team <hello@example.org>'
  provider()
  for (const service of services) {
    const result = await call('POST', { ...input, service: service.id })
    assert.deepEqual(result.body, { saved: true, notified: true })
    const message = JSON.parse(fetch.mock.calls.at(-2).arguments[1].body)
    assert.equal(message.from, env.RESEND_FROM)
    assert.deepEqual(message.to, [service.email])
    assert.ok(message.subject.includes(service.title))
  }
})

test('replays, conflicting request keys, limits and failed storage never cause an email', async () => {
  for (const [state, status] of [
    ['sent', 200], ['pending', 200], ['failed', 200], ['limited', 429], ['conflict', 409], ['invalid', 503],
  ]) {
    const before = fetch.mock.callCount()
    fetch.mock.mockImplementation(async () => Response.json(state))
    const response = await call()
    assert.equal(response.statusCode, status)
    if (status === 200) assert.deepEqual(response.body, { saved: true, notified: state === 'sent' })
    assert.equal(fetch.mock.callCount(), before + 2)
  }
  const before = fetch.mock.callCount()
  fetch.mock.mockImplementation(async () => new Response('database details', { status: 500 }))
  const failed = await call()
  assert.equal(failed.statusCode, 503)
  assert.doesNotMatch(failed.body.error, /database details/)
  assert.equal(fetch.mock.callCount(), before + 2)
})

test('notification outages preserve a successful submission without claiming that an email was sent', async () => {
  for (const send of [
    async () => new Response('private provider message', { status: 403 }),
    async () => { throw new Error('Mail service unreachable') },
  ]) {
    provider(send)
    assert.deepEqual((await call()).body, { saved: true, notified: false })
    assert.deepEqual(JSON.parse(fetch.mock.calls.at(-1).arguments[1].body), { delivery: 'failed' })
  }
})

test('rename the displayed service for new briefs without changing the route or exposing draft titles', async () => {
  const live = structuredClone(defaultSettings)
  const draft = structuredClone(defaultSettings)
  live.content.brand.services[0].title = 'Production package'
  draft.content.brand.services[0].title = 'Unreleased campaign'
  live.content.brand.services[0].email = 'untrusted@example.org'
  provider(undefined, { ...live, schemaVersion: 2, history: { draft } })
  assert.deepEqual((await call()).body, { saved: true, notified: true })
  const [, save, mail] = fetch.mock.calls.map(item => JSON.parse(item.arguments[1].body ?? 'null'))
  assert.equal(save.p_fields.service, 'Production package')
  assert.deepEqual(mail.to, [inbox])
  assert.match(mail.subject, /Production package/)
  assert.doesNotMatch(mail.text, /Unreleased campaign/)
})
