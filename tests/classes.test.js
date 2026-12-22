import assert from 'node:assert/strict'
import { env } from 'node:process'
import test from 'node:test'
import handler from '../api/classes.js'
import { cleanName, getAllClasses, getClasses } from '../server/classes.js'
import { defaultSettings } from '../src/site-defaults.js'

// Never use a developer's database when exercising the public handler.
delete env.SUPABASE_URL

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
    { ...sample, is_canceled: true },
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
  const rows = await getClasses(now, async () => Response.json({ results }), 6)
  assert.deepEqual(rows.map(row => row.id), ['1', '2', '3', '4', '5', '6'])
  assert.deepEqual(rows.map(row => row.status), [
    'waitlist', 'full', 'upcoming', 'upcoming', 'scheduled', 'scheduled',
  ])
  assert.equal(rows[3].bookingOpens, booking)
  const all = await getClasses(now, async () => Response.json({ results }), 500)
  assert.equal(all.length, 7)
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
  assert.match(ok.headers.get('cache-control'), /s-maxage=120/)
  const post = await call('POST')
  assert.equal(post.statusCode, 405)
  assert.equal(post.headers.get('allow'), 'GET')
  // One request per studio: The Mat and The Pink Room.
  assert.equal(request.mock.callCount(), 2)
})

const event = {
  id: '1e43d41d-32a0-49b9-bad3-f406e955aea6',
  name: 'Outdoor Sculpt',
  start: '2027-01-01T04:01:00.000Z',
  minutes: 30,
  bookingUrl: 'https://example.org/reserve?group=outdoor',
  location: 'The park',
}

function withSettings(t, settings, studio) {
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() })
  env.SUPABASE_URL = 'https://settings.test'
  env.SUPABASE_SERVICE_ROLE_KEY = 'test-only'
  t.after(() => {
    delete env.SUPABASE_URL
    delete env.SUPABASE_SERVICE_ROLE_KEY
  })
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.origin === 'https://settings.test') return Response.json([{ settings, revision: 2 }])
    return studio(url)
  })
}

test('returns every visible class and event in time order, applying only visible notes and preserving studio statuses', async t => {
  const results = Array.from({ length: 8 }, (_, i) => ({
    ...sample, id: i + 1,
    status: i === 2 ? 'Waitlist' : null,
    start_datetime: new Date(now.getTime() + (i + 2) * 60000).toISOString(),
  }))
  withSettings(t, {
    ...defaultSettings,
    events: [
      { ...event, privateNotes: 'Unpublished' },
      { ...event, id: '735f34fe-4383-409b-b5fd-f15c688f97b7', start: now.toISOString() },
    ],
    overrides: {
      1: { hidden: true, note: 'Private note' },
      2: { hidden: true, note: '' },
      3: { hidden: false, note: 'Bring water', status: 'scheduled', bookingUrl: 'https://example.org' },
    },
  }, () => Response.json({ results }))
  const res = await call()
  const { classes } = res.body
  assert.equal(res.statusCode, 200)
  assert.match(res.headers.get('cache-control'), /s-maxage=60$/)
  assert.deepEqual(Object.keys(res.body), ['classes'])
  assert.deepEqual(classes.map(item => item.id), [event.id, '3', '4', '5', '6', '7', '8'])
  assert.deepEqual(classes[0], event)
  assert.deepEqual(classes[1], {
    id: '3', name: 'Sculpt', start: results[2].start_datetime, minutes: 60,
    bookingOpens: null, status: 'waitlist', note: 'Bring water',
  })
  assert.doesNotMatch(JSON.stringify(res.body), /Private|Unpublished|overrides|revision/)
})

test('shows manual events without caching an outage at the studio', async t => {
  withSettings(t, { ...defaultSettings, events: [event] }, () => new Response('', { status: 503 }))
  const res = await call()
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.body, { classes: [event], missing: ['mat', 'pink'] })
  assert.equal(res.headers.get('cache-control'), 'no-store')
})

test('a broken settings read cannot accidentally publish hidden classes or invalid links', async t => {
  withSettings(t, { ...defaultSettings, events: [{ ...event, bookingUrl: 'javascript:bad()' }] },
    () => Response.json({ results: [sample] }))
  const res = await call()
  assert.equal(res.statusCode, 503)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.deepEqual(Object.keys(res.body), ['error'])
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

test('adds every Pink Room class, Restorative included, with its own IDs and clean names, and keeps The Mat’s IDs unchanged', async () => {
  const pink = {
    ...sample, id: 6645, name: 'Yoga Sculpt', class_type: { name: 'Yoga Sculpt', duration: 60 },
    instructors: [{ id: '6117', name: 'Kaitlyn Edejer' }], start_datetime: '2027-01-04T14:20:00Z',
  }
  const restorative = { ...pink, id: 6734, name: 'Restorative Yoga-60 MIN', class_type: { name: 'Restorative Yoga-60 MIN', duration: 60 }, start_datetime: '2027-01-02T02:00:00Z' }
  const rows = await getAllClasses(now, async url => {
    if (url.origin === 'https://thepinkstudios.marianatek.com') {
      assert.equal(url.searchParams.get('instructor'), '6117')
      return Response.json({ results: [restorative, pink] })
    }
    assert.equal(url.origin, 'https://thematwellness.marianatek.com')
    return Response.json({ results: [sample] })
  }, 500)
  assert.deepEqual(rows.map(row => [row.id, row.studio, row.classId, row.name]), [
    ['pink-6734', 'pink', '6734', 'Restorative Yoga'],
    ['pink-6645', 'pink', '6645', 'Yoga Sculpt'],
    ['11', undefined, undefined, 'Sculpt'],
  ])
})

test('still shows one studio’s classes when the other studio is down, and fails only when both are', async () => {
  const rows = await getAllClasses(now, async url => url.origin === 'https://thematwellness.marianatek.com'
    ? Response.json({ results: [sample] }) : new Response('down', { status: 503 }), 500)
  assert.deepEqual(rows.map(row => row.id), ['11'])
  await assert.rejects(getAllClasses(now, async () => new Response('down', { status: 503 })))
})

test('drops a repeated class length from names only when it matches the real length', () => {
  assert.equal(cleanName('Restorative Yoga-60 MIN', 60), 'Restorative Yoga')
  assert.equal(cleanName('Restorative Yoga - 60 min', 60), 'Restorative Yoga')
  assert.equal(cleanName('Sculpt-45 MIN', 60), 'Sculpt-45 MIN')
  assert.equal(cleanName('HIIT 45', 45), 'HIIT 45')
  assert.equal(cleanName('60 MIN', 60), '60 MIN')
  assert.equal(cleanName('Yoga Sculpt', 60), 'Yoga Sculpt')
})

test('keeps both studios apart when their class IDs match, with notes and hiding applied to the right one', async t => {
  const at = minutes => new Date(now.getTime() + minutes * 60000).toISOString()
  const mat = Array.from({ length: 6 }, (_, i) => ({ ...sample, id: 6734 + i, start_datetime: at(10 + i * 10) }))
  const pink = Array.from({ length: 6 }, (_, i) => ({
    ...sample, id: 6734 + i, name: i ? 'Yoga Sculpt' : 'Restorative Yoga-60 MIN',
    class_type: { duration: 60 }, instructors: [{ id: '6117' }], start_datetime: at(15 + i * 10),
  }))
  withSettings(t, {
    ...defaultSettings,
    events: [{ ...event, start: at(5) }],
    overrides: { 6734: { hidden: true, note: '' }, 'pink-6735': { hidden: false, note: 'Bring a towel' }, 'pink-6736': { hidden: true, note: '' } },
  }, url => Response.json({ results: url.origin === 'https://thepinkstudios.marianatek.com' ? pink : mat }))
  const { body } = await call()
  const ids = body.classes.map(item => item.id)
  assert.equal(ids.length, 1 + 12 - 2)
  assert.ok(!ids.includes('6734') && ids.includes('pink-6734'), 'hiding The Mat’s 6734 leaves the Pink Room’s')
  assert.ok(ids.includes('6736') && !ids.includes('pink-6736'), 'hiding the Pink Room’s 6736 leaves The Mat’s')
  assert.equal(body.classes.find(item => item.id === 'pink-6735').note, 'Bring a towel')
  assert.equal(body.classes.find(item => item.id === '6735').note, undefined)
  assert.equal(body.classes.find(item => item.id === 'pink-6734').name, 'Restorative Yoga')
  assert.equal(ids[0], event.id)
  assert.ok(body.classes.length > 8, 'more than eight rows reach the page, so Show all has something to show')
})

test('names a studio that didn’t load and doesn’t cache the partial list', async t => {
  withSettings(t, defaultSettings, url => url.origin === 'https://thematwellness.marianatek.com'
    ? Response.json({ results: [sample] }) : new Response('down', { status: 503 }))
  const res = await call()
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.body.missing, ['pink'])
  assert.deepEqual(res.body.classes.map(item => item.id), ['11'])
  assert.equal(res.headers.get('cache-control'), 'no-store')
})
