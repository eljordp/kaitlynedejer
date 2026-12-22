import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { links, services } from '../src/content.js'
import {
  brandLists, defaultContent, formatViews, limits, mediaOptions, parseViews, validateContent,
} from '../src/editor-model.js'

const copy = () => structuredClone(defaultContent)
function invalid(edit, message) {
  const value = copy()
  edit(value)
  assert.throws(() => validateContent(value), message)
}

test('original photo order, links, stats and fixed service IDs survive validation and serialization', () => {
  const content = validateContent(JSON.parse(JSON.stringify(defaultContent)))
  assert.deepEqual(content, defaultContent)
  assert.equal(content.hero.photos[0].image, 'kaitlyn-sculpt')
  assert.equal(content.hero.photos.length, 6)
  assert.equal(content.about.photos.length, 2)
  assert.equal(content.classes.requestUrl, links.events)
  assert.equal(content.classes.pinkUrl, links.pinkDirections)
  assert.equal(content.about.collectiveUrl, links.collective)
  assert.deepEqual(content.brand.services.map(item => item.id), services.map(item => item.id))
  assert.equal(content.brand.posts[0].views, 32100000)
  const lists = brandLists(content.brand)
  assert.equal(lists.selected.length, 6)
  assert.equal(lists.mostViewed.length, 10)
  assert.equal(lists.feed.length, 14)
})

test('only editable fields reach the public projection, with no aliases into the submitted objects', () => {
  const content = copy()
  content.owner = 'private'
  content.classes.bookingUrl = 'https://example.com'
  content.brand.services[1].email = 'wrong@example.org'
  content.brand.posts[0].secret = 'private'
  content.hero.photos[0].storagePath = 'private'
  content.hero.location = '  Bay area  '
  const result = validateContent(content)
  content.brand.stats.items[0][0] = '1M'
  content.brand.selected.reverse()
  content.brand.partners.length = 0
  const expected = copy()
  expected.hero.location = 'Bay area'
  assert.deepEqual(result, expected)
  invalid(c => { c.brand.services[0].id = 'sponsored' }, /service IDs/)
  invalid(c => { c.brand.services.reverse() }, /service IDs/)
  invalid(c => { c.brand.services.pop() }, /4 services/)
  invalid(c => { c.brand.services[0].title = 'New\nSubject' }, /Service title/)
})

test('view parsing is exact and rejects invalid groups, typos, fractions and non-finite counts', () => {
  for (const [text, expected] of [['32,100,000', 32100000], ['32.1M', 32100000], ['1.005K', 1005],
    ['1.000000001b', 1000000001], ['20k', 20000], ['0', 0], [55, 55]]) {
    assert.equal(parseViews(text), expected)
  }
  for (const input of ['', false, null, {}, '123,45', '1,234M', '12.3', '12..3M', '+1', '-5', '2e5',
    '1.0001K', '1t', '5 M', '10 views', 'Infinity', NaN, Infinity, -2, 5.1, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => parseViews(input), /view count/)
  }
  assert.equal(formatViews(32100000), '32.1M')
  const c = copy()
  c.brand.stats.items[0][0] = '999,999,999,999'
  c.brand.stats.items[1][0] = '12,345'
  c.brand.posts[0].views = '1.005K'
  const { brand } = validateContent(c)
  assert.equal(brand.posts[0].views, 1005)
  assert.equal(brand.stats.items[0][0], '999999999999')
  assert.equal(brand.stats.items[1][0], '12345')
  assert.deepEqual(validateContent({ ...c, brand }).brand.stats, brand.stats)
})

test('selected order, pinning, ranking, link-only rows and shared clips are independent', () => {
  const c = copy()
  const { brand, notes } = c
  const first = brand.posts[0]
  const second = brand.posts[1]
  second.video = first.video
  second.views = '100M'
  brand.selected.reverse()
  brand.mostViewed.push(first.id, second.id)
  const saved = validateContent(c)
  const lists = brandLists(saved.brand)
  assert.deepEqual(lists.selected.map(item => item.id), brand.selected)
  assert.equal(lists.mostViewed[0].id, second.id)
  assert.equal(lists.feed[0].id, second.id)
  assert.equal(lists.feed.filter(item => item.video === first.video).length, 2)
  assert.equal(lists.feed.filter(item => item.id === first.id).length, 1)
  assert.ok(lists.feed.every(item => item.video))
  assert.equal(saved.notes.mostId, notes.mostId)
})

test('empty lists and absent media stay hidden, with a static single photo', () => {
  const c = copy()
  c.hero.photos.length = 1
  c.hero.photos[0].caption = ''
  c.about.photos = []
  c.classes.places = []
  c.classes.sculptMedia.video = ''
  c.classes.eventMedia = { video: '', image: '', alt: '' }
  c.notes = { most: '', tap: '', swipe: '', scroll: '', watch: '', mostId: '' }
  Object.assign(c.brand, { selected: [], mostViewed: [], posts: [], partners: [] })
  assert.deepEqual(validateContent(c), c)
  assert.deepEqual(brandLists(c.brand), { selected: [], mostViewed: [], feed: [] })
  assert.equal(validateContent(c).classes.requestUrl, links.events)
})

test('photos enforce bounds and focal positions, while all text and links have limits', () => {
  invalid(c => { c.hero.photos = [] }, /cover photos/)
  invalid(c => { c.hero.photos = Array(9).fill(c.hero.photos[0]) }, /cover photos/)
  invalid(c => { c.about.photos.push(c.hero.photos[0]) }, /About photos/)
  invalid(c => { c.hero.photos[0].id = c.hero.photos[1].id }, /unique ID/)
  invalid(c => { c.hero.photos[0].alt = ' ' }, /description/)
  invalid(c => { c.hero.photos[0].caption = 'x'.repeat(limits.caption + 1) }, /Caption/)
  for (const x of [101, -1, 0.5, null, '3']) invalid(c => { c.hero.photos[0].x = x }, /focal point/)
  invalid(c => { c.notes.most = 'x'.repeat(31) }, /Featured post/)
  invalid(c => { c.footer.copyright = '\uD800' }, /Copyright name/)
  invalid(c => { c.classes.places = Array(25).fill('Here') }, /places/)
  invalid(c => { c.brand.partners = Array(41).fill('Here') }, /partners/)
  invalid(c => { c.brand.stats.items.pop() }, /highlights/)
  for (const bad of ['https:///missing-host', 'javascript:alert(1)', 'http://example.org', 'https://person:pw@example.org',
    'https://example.org/\u0000', 'https://example.org/with space', 'https://example.org/' + 'a'.repeat(1000)]) {
    invalid(c => { c.classes.requestUrl = bad }, /request link/)
    invalid(c => { c.brand.posts[0].url = bad }, /post link/)
    invalid(c => { c.about.collectiveUrl = bad }, /Collective website/)
  }
})

test('memberships reject duplicates, missing posts, broken media, detached notes and oversize lists', () => {
  invalid(c => { c.brand.posts[1].id = c.brand.posts[0].id }, /unique ID/)
  invalid(c => { c.brand.selected.push(c.brand.selected[0]) }, /Selected work/)
  invalid(c => { c.brand.mostViewed.push('deleted') }, /Most viewed/)
  invalid(c => { c.brand.posts[0].image = '' }, /cover/)
  invalid(c => { c.brand.selected.pop() }, /Choose a list/)
  invalid(c => { c.notes.mostId = c.brand.mostViewed[0] }, /note/)
  invalid(c => { c.brand.selected.push(...c.brand.mostViewed.slice(0, 3)) }, /8 Selected work/)
  invalid(c => { c.brand.mostViewed.push(...c.brand.selected) }, /15 Most viewed/)
})

test('the media catalogue matches the bundled library and rejects test-only keys', () => {
  const options = mediaOptions()
  for (const key of options.image) assert.ok(existsSync('public/img/' + key + '.jpg'), key)
  for (const key of options.video) assert.ok(existsSync('public/video/' + key + '.mp4') && options.image.includes(key), key)
  assert.deepEqual(new Set(options.video.map(name => name + '.mp4')), new Set(readdirSync('public/video').filter(name => name.endsWith('.mp4'))))
  assert.ok(!options.image.includes('share'))
  for (const key of ['../profile', '/img/profile.jpg', 'https://example.org/file.jpg', 'pilot-portrait', 'pilot-clip', 'toString']) {
    invalid(c => { c.hero.photos[0].image = key }, /library/)
    invalid(c => { c.brand.posts[0].video = key }, /library/)
  }
})
