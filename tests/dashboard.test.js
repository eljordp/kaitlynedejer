import assert from 'node:assert/strict'
import test from 'node:test'
import { isHttps, manage, pacificInput, pacificStart, setOverride } from '../src/dashboard/helpers.js'

test('Pacific dates round-trip across midnight, summer time and the year boundary', () => {
  for (const [instant, input] of [
    ['2027-05-22T07:00:00.000Z', '2027-05-22T00:00'],
    ['2027-01-01T05:30:00.000Z', '2026-12-31T21:30'],
    ['2027-03-14T10:30:00.000Z', '2027-03-14T03:30'],
  ]) {
    assert.equal(pacificInput(instant), input)
    assert.equal(pacificStart(input), instant)
  }
})

test('Pacific time rejects skipped hours, preserves a saved fall time, and handles invalid input', () => {
  assert.equal(pacificStart('2027-03-14T02:30'), null)
  assert.equal(pacificStart('2027-02-30T16:30'), null)
  assert.equal(pacificStart(''), null)
  assert.equal(pacificStart('2027-11-07T01:30'), '2027-11-07T08:30:00.000Z')
  const saved = '2027-11-07T09:30:00.000Z'
  assert.equal(pacificStart('2027-11-07T01:30', saved), saved)
})

test('hiding and restoring a class preserves notes and removes empty overrides', () => {
  const initial = { 99: { note: 'Bring water', hidden: true } }
  const noted = setOverride(initial, 42, { note: 'New location' })
  const hidden = setOverride(noted, 42, { hidden: true })
  const restored = setOverride(hidden, 42, { hidden: false })
  assert.deepEqual(restored, noted)
  assert.equal(hidden[42].hidden, true)
  assert.deepEqual(setOverride(restored, 42, { note: '' }), initial)
  assert.equal(42 in initial, false)
})

test('dashboard link editor accepts HTTPS links without embedded credentials', () => {
  assert.ok(isHttps('https://example.com/book?class=3&day=5'))
  for (const url of ['https://', 'javascript:alert(1)', 'http://example.com', 'https://a:b@example.com', 'https://ex ample.com']) {
    assert.equal(isHttps(url), false)
  }
})

test('dashboard saves include the revision and surface conflicts without retrying', async t => {
  const body = { revision: 'abc', settings: { intro: 'Hello' } }
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/manage')
    assert.equal(options.method, 'PUT')
    assert.equal(options.cache, 'no-store')
    assert.deepEqual(JSON.parse(options.body), body)
    return Response.json({ error: 'Newer changes' }, { status: 409 })
  })
  await assert.rejects(manage('PUT', body), { status: 409, message: 'Newer changes' })
  assert.equal(request.mock.callCount(), 1)
})

test('dashboard keeps owner sign-in requests on this origin and only accepts confirmed responses', async t => {
  const body = { action: 'login', email: 'owner@example.org' }
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/manage')
    assert.equal(options.credentials, 'same-origin')
    assert.equal(options.redirect, 'error')
    assert.equal(options.method, 'POST')
    assert.deepEqual(JSON.parse(options.body), body)
    return Response.json({ ok: true })
  })
  assert.deepEqual(await manage('POST', body), { ok: true })
  request.mock.mockImplementation(async () => new Response('<html></html>'))
  await assert.rejects(manage('POST', body), /didn’t respond/)
  request.mock.mockImplementation(async () => Response.json({ error: 'Sign in' }, { status: 401 }))
  await assert.rejects(manage('GET'), { status: 401, message: 'Sign in' })
})
