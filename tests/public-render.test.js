import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { links, inbox, services } from '../src/content.js'
import { defaultSettings } from '../src/site-defaults.js'
import { brandLists } from '../src/editor-model.js'
import { mediaVideo } from '../src/media-url.js'
import { watch } from '../src/player.js'

// Compile the real JSX in memory without listening on a port or starting the API.
let vite, App, Viewer, EmailContacts
before(async () => {
  vite = await createServer({
    configFile: false, server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true }, appType: 'custom',
  })
  App = (await vite.ssrLoadModule('/src/App.jsx')).default
  Viewer = (await vite.ssrLoadModule('/src/components/Viewer.jsx')).default
  EmailContacts = (await vite.ssrLoadModule('/src/components/EmailContacts.jsx')).default
})
after(async () => { await vite?.close() })

function render(profile, props = {}) {
  return renderToStaticMarkup(createElement(App, { profile, ...props }))
}

test('published copy, destinations, crops and labels use the same saved profile', () => {
  const profile = structuredClone(defaultSettings)
  const { hero, classes, brand, about, footer } = profile.content
  Object.assign(hero, { firstName: 'Alex', lastName: 'River', linksLabel: 'Directory' })
  Object.assign(hero.photos[0], { x: 18, y: 85, image: 'gallery-4', alt: 'First portrait' })
  Object.assign(classes, {
    matLabel: 'New address', matUrl: 'https://example.org/map',
    privateTitle: 'Small groups', requestUrl: 'https://example.org/request',
    requestLabel: 'Arrange a class', places: ['Oakland', 'Concord'], firstVisit: 'Welcome!',
  })
  Object.assign(about, { heading: 'Meet Alex', collectiveUrl: 'https://example.org/team' })
  Object.assign(footer, { personalLabel: 'Direct email', sponsoredLabel: 'Managed projects' })
  Object.assign(brand.services[1], { title: 'Sponsored recipe', text: 'A custom recipe', email: 'fake@example.org' })
  Object.assign(brand.stats, { checked: 'Confirmed in September', items: [['3M', 'Plays']] })
  const html = render(profile)
  for (const text of ['Alex River', 'Directory', '/img/gallery-4.jpg', 'First portrait', 'object-position:18% 85%',
    'New address', 'https://example.org/map', 'Small groups', 'Oakland and Concord.', 'Welcome!',
    'Meet Alex', 'https://example.org/team', 'Direct email', 'Managed projects', 'A custom recipe',
    'Confirmed in September', '3M', 'Plays', 'mailto:' + inbox, 'mailto:' + services[1].email]) {
    assert.ok(html.includes(text), text)
  }
  assert.equal(html.split('href="https://example.org/request"').length - 1, 3)
  assert.equal(html.split('Arrange a class').length - 1, 2)
  assert.ok(html.includes('<option value="sponsored">Sponsored recipe</option>'))
  assert.ok(!html.includes('fake@example.org'))
  assert.ok(!html.includes(links.events))
  assert.ok(!html.includes(links.collective))
  assert.ok(!html.includes(links.directions))
  assert.ok(renderToStaticMarkup(createElement(EmailContacts)).includes('mailto:' + inbox))
})

test('preview keeps local navigation, shows the supplied first eight dates and removes outbound actions', () => {
  const classes = Array.from({ length: 9 }, (_, index) => ({
    id: 'event-' + index, start: '2027-02-01T17:00:00Z', minutes: 55,
    name: 'Preview date ' + index, bookingUrl: 'https://example.org/private', note: 'A note',
  }))
  const html = render(defaultSettings, { preview: true, schedule: { classes, missing: ['pink'] } })
  assert.ok(html.includes('href="#sculpt"'))
  assert.ok(html.includes('A note'))
  assert.ok(html.includes('Preview date 7'))
  assert.ok(!html.includes('Preview date 8'))
  assert.ok(html.includes('Show all 9 dates'))
  assert.ok(html.includes('The Pink Room’s classes didn’t load'))
  assert.ok(!html.includes('Checking the studio schedules'))
  assert.ok(!/<a [^>]*href="(?!#)/.test(html))
  assert.ok(!html.includes('<form'))
  assert.ok(/<button [^>]*disabled="">Start a brand inquiry/.test(html))
})

test('sparse lists never invent layers, removed clips, partners or actions', () => {
  const profile = structuredClone(defaultSettings)
  const { hero, classes, brand, about, notes } = profile.content
  hero.photos.length = 1
  about.photos = []
  classes.places = []
  classes.eventMedia = classes.sculptMedia = { video: '', image: '', alt: '' }
  brand.posts = brand.mostViewed = brand.selected = brand.partners = []
  notes.mostId = ''
  const html = render(profile)
  for (const absent of ['Next photo', 'instant', 'tap-hint', 'class-image', 'event-clip', '<video',
    classes.placesIntro, hero.partnersLabel, brand.topHeading, brand.selectedHeading, notes.most, notes.watch]) {
    assert.ok(!html.includes(absent), absent)
  }
  assert.ok(html.includes(classes.requestUrl))
  assert.ok(html.includes(about.heading))
  for (const length of [2, 3, 4]) {
    hero.photos = defaultSettings.content.hero.photos.slice(0, length)
    const stack = render(profile)
    assert.equal(stack.split('class="behind ').length - 1, length - 2)
    assert.ok(stack.includes('Next photo'))
  }
})

test('the partner strip uses each logo once for screen readers and keeps the dashboard order', () => {
  const profile = structuredClone(defaultSettings)
  const strip = () => render(profile).split('class="track">')[1].split('</div>')[0]
  const labels = [...strip().matchAll(/role="img" aria-label="([^"]+)"( aria-hidden="true")?/g)]
  const { partners } = profile.content.brand
  assert.deepEqual(labels.filter(match => !match[2]).map(match => match[1]), partners)
  assert.deepEqual(labels.filter(match => match[2]).map(match => match[1]), partners)
  const rows = [...strip().matchAll(/--row:(\d+)/g)].map(match => match[1])
  assert.equal(new Set(rows).size, partners.length)

  profile.content.brand.partners = ['NIKE', 'New & Local', "Burt's Bees", 'J.C. Penney']
  const edited = strip()
  assert.ok(!edited.includes('aria-hidden'))
  assert.equal(edited.match(/class="partner-logo"/g).length, 3)
  assert.match(edited, /aria-label="NIKE".*<span>New &amp; Local<\/span>.*aria-label="Burt&#x27;s Bees".*aria-label="J.C. Penney"/)
  assert.deepEqual([...edited.matchAll(/--row:(\d+)/g)].map(match => match[1]), [rows[11], rows[0], rows[7]])
})

test('post identity, original links and the handwritten feature survive reorder and reused files', () => {
  const profile = structuredClone(defaultSettings)
  const { brand, notes } = profile.content
  const [first, second] = brand.posts
  const link = brand.posts.find(item => !item.video)
  Object.assign(second, { video: first.video, image: 'gallery-6', title: 'Other card', platform: 'Video site' })
  brand.posts = [first, second, link]
  brand.selected = [second.id, first.id]
  brand.mostViewed = [link.id, first.id]
  const html = render(profile)
  const samples = html.slice(html.indexOf('class="sample-row"'), html.indexOf('class="top-posts"'))
  assert.ok(samples.indexOf('Other card') < samples.indexOf('Burt’s Bees'))
  assert.ok(samples.indexOf('Burt’s Bees') < samples.indexOf(notes.most))
  assert.ok(html.includes(link.url))
  const { feed } = brandLists(brand)
  const viewer = renderToStaticMarkup(createElement(Viewer, { feed, start: 1, notes }))
  assert.equal(viewer.split('class="slide"').length - 1, 2)
  assert.ok(viewer.includes('Watch on Video site'))
  assert.ok(viewer.includes('/img/gallery-6.jpg'))
  assert.ok(viewer.includes(second.url))
  assert.ok(!viewer.includes(link.url))
  assert.ok(!viewer.includes(notes.swipe))
  const single = renderToStaticMarkup(createElement(Viewer, { feed: [second], start: 0, notes }))
  assert.ok(!single.includes('viewer-nav'))
  assert.ok(!single.includes(notes.swipe))
})

test('video slots defer sources, preserve explicit covers, and allow a photo-only teaching slot', () => {
  const profile = structuredClone(defaultSettings)
  const { classes, brand } = profile.content
  classes.sculptMedia = { image: 'gallery-2', video: '', alt: 'Teaching on the lawn' }
  classes.eventMedia = { image: 'gallery-4', video: 'sculpt-class', alt: 'Outside event' }
  brand.stats.items[1][0] = '123456789012'
  const html = render(profile)
  assert.ok(html.includes('/img/gallery-2.jpg" alt="Teaching on the lawn"'))
  assert.ok(html.includes('poster="/img/gallery-4.jpg"'))
  assert.ok(html.includes('aria-label="Outside event"'))
  assert.ok(html.includes('class="stats wide"'))
  assert.ok(!/<video [^>]*src=/.test(html))
  assert.ok(!html.includes('autoplay='))
})

test('opening a post starts the first audible play synchronously during the tap', t => {
  const plays = []
  globalThis.document = {
    createElement() {
      return {
        setAttribute() {},
        play() {
          plays.push([this.src, this.muted, this.playsInline])
          return Promise.resolve()
        },
      }
    },
  }
  t.after(() => { delete globalThis.document })
  const post = defaultSettings.content.brand.posts[0]
  watch(post)
  assert.deepEqual(plays, [[mediaVideo(post.video), false, true]])
})
