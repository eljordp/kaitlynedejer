import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { shops, socials } from '../src/content.js'
import { defaultSettings } from '../src/site-defaults.js'
import { publicProfile } from '../src/site-profile.js'
import { refreshDelay, visibleClasses, watchSchedule } from '../src/site-schedule.js'

test('the bundled profile preserves existing link labels, order and destinations', () => {
  const { events, overrides, ...profile } = defaultSettings
  assert.deepEqual(events, [])
  assert.deepEqual(overrides, {})
  assert.deepEqual(publicProfile(null), profile)
  assert.deepEqual(profile.socials.map(({ label, url }) => [label, url]), socials.map(pair => pair.slice(0, 2)))
  assert.deepEqual(profile.shops.map(({ label, url }) => [label, url]), shops)
})

test('profile updates handle new labels, hidden sections and invalid fields independently', () => {
  const link = { label: 'Newsletter', url: 'https://example.org/news' }
  const update = { intro: 'Hello!', bio: 'First.\n\nSecond.', socials: [link], shops: [] }
  assert.deepEqual(publicProfile({ ...update, overrides: {}, events: [] }), { ...update, content: defaultSettings.content })
  const invalid = publicProfile({
    intro: 4,
    bio: update.bio,
    shops: [{ label: 'Shop', url: 'javascript:invalid()' }],
    socials: [null],
  })
  assert.deepEqual(invalid, { ...publicProfile(null), bio: update.bio })
})

const now = Date.parse('2027-01-01T12:00:00Z')
const item = { id: '42', name: 'Sculpt', start: '2027-01-01T12:01:00Z', minutes: 50 }

test('cached schedules drop invalid, canceled and expired classes and unsafe booking links', () => {
  assert.deepEqual(visibleClasses([
    item,
    { ...item, start: 'bad date' },
    { ...item, start: new Date(now).toISOString() },
    { ...item, status: 'cancelled' },
    { ...item, is_canceled: true },
    { ...item, bookingUrl: 'http://example.org' },
    { ...item, bookingUrl: 'https://name:password@example.org' },
  ], now), [item])
  assert.deepEqual(visibleClasses(null, now), [])
})

test('opening times cause a new check without guessing a booking status', () => {
  const upcoming = { ...item, status: 'upcoming', bookingOpens: '2027-01-01T12:00:30Z' }
  assert.equal(refreshDelay([upcoming], now), 30000)
  assert.equal(refreshDelay([upcoming], now + 30000), 30000)
  assert.deepEqual(visibleClasses([upcoming], now + 30000), [{ ...upcoming, bookingOpens: null }])
  assert.equal(refreshDelay([], now), 120000)
})

test('an open page expires classes before a slow response, refreshes on return and stops on unmount', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now })
  globalThis.document = new EventTarget()
  t.after(() => { delete globalThis.document })
  let resolve
  const request = t.mock.method(globalThis, 'fetch', () => new Promise(done => { resolve = done }))
  const seen = []
  const stop = watchSchedule(rows => seen.push(rows))
  resolve(Response.json({ classes: [item] }))
  await setImmediate()
  assert.deepEqual(seen, [[item]])
  t.mock.timers.tick(60000)
  assert.deepEqual(seen.at(-1), [])
  assert.equal(request.mock.callCount(), 2)
  resolve(Response.json({ classes: [item] }))
  await setImmediate()
  assert.deepEqual(seen.at(-1), [])
  document.hidden = true
  t.mock.timers.tick(120000)
  assert.equal(request.mock.callCount(), 2)
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(request.mock.callCount(), 3)
  stop()
  assert.ok(request.mock.calls[2].arguments[1].signal.aborted)
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(request.mock.callCount(), 3)
})
