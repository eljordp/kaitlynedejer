import assert from 'node:assert/strict'
import test from 'node:test'
import handler from '../api/classes.js'
import { getClasses } from '../server/classes.js'

const now = new Date('2027-01-01T04:00:00Z')
const sample = {
  id: 11,
  name: 'Sculpt',
  class_type: { duration: 60 },
  location: { id: '48717' },
  instructors: [{ id: 1234 }, { id: '6139' }],
  start_datetime: '2027-01-05T17:00:00Z',
  status: null,
  is_cancelled: false,
  available_spot_count: 5,
}

test('requests one 32-day lookahead based on the studio date, with a timeout', async () => {
  const rows = await getClasses(now, async (url, { signal }) => {
    assert.equal(url.origin, 'https://thematwellness.marianatek.com')
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      min_start_date: '2026-12-31',
      max_start_date: '2027-02-01',
      page_size: '500',
      location: '48717',
      instructor: '6139',
      region: '48541',
    })
    assert.ok(signal instanceof AbortSignal)
    return Response.json({ results: [] })
  })
  assert.deepEqual(rows, [])
})

test('shows only future, active classes for this instructor and studio, with public fields only', async () => {
  const results = [
    sample,
    { ...sample, location: { id: '99999' } },
    { ...sample, instructors: [{ id: '5555', name: 'KK Edejer' }] },
    { ...sample, is_cancelled: true },
    { ...sample, status: 'Class Cancelled' },
    { ...sample, start_datetime: now.toISOString() },
    { ...sample, start_datetime: '2026-12-01T17:00:00Z' },
    { ...sample, start_datetime: 'invalid' },
  ]
  const rows = await getClasses(now, async () => Response.json({ results }))
  assert.deepEqual(rows, [{
    id: '11', name: 'Sculpt', start: sample.start_datetime,
    minutes: 60, status: 'scheduled', bookingOpens: null,
  }])
})

test('returns the earliest six classes with studio booking statuses and opening times', async () => {
  const booking = '2027-01-02T09:00:00-08:00'
  const results = ['Waitlist Only', 'Class Full', 'Not Open', null, null, null, null]
    .map((status, i) => ({
      ...sample, id: String(i + 1), status,
      start_datetime: `2027-01-0${i + 3}T17:00:00Z`,
      booking_start_datetime: i === 3 ? booking : null,
    })).reverse()
  const rows = await getClasses(now, async () => Response.json({ results }))
  assert.deepEqual(rows.map(row => row.id), ['1', '2', '3', '4', '5', '6'])
  assert.deepEqual(rows.map(row => row.status), [
    'waitlist', 'full', 'upcoming', 'upcoming', 'scheduled', 'scheduled',
  ])
  assert.equal(rows[3].bookingOpens, booking)
})

async function call(method = 'GET') {
  const res = {
    statusCode: 200,
    headers: new Headers(),
    setHeader(name, value) { this.headers.set(name, value) },
    end(body) { this.body = JSON.parse(body) },
  }
  await handler({ method }, res)
  return res
}

test('caches a valid empty schedule and rejects unsupported methods', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ results: [] }))
  const ok = await call()
  assert.deepEqual(ok.body, { classes: [] })
  assert.match(ok.headers.get('cache-control'), /s-maxage=600/)
  const post = await call('POST')
  assert.equal(post.statusCode, 405)
  assert.equal(post.headers.get('allow'), 'GET')
  assert.equal(request.mock.callCount(), 1)
})

test('reports unavailable schedules as uncached 503 responses', async t => {
  const request = t.mock.method(globalThis, 'fetch')
  for (const failure of [
    async () => new Response('Busy', { status: 429 }),
    async () => Response.json({}),
    async () => { throw new Error('Request timed out') },
  ]) {
    request.mock.mockImplementation(failure)
    const res = await call()
    assert.equal(res.statusCode, 503)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.match(res.body.error, /temporarily unavailable/)
  }
})
