import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { defaultContent, sectionIds, validateContent } from '../src/editor-model.js'
import { defaultPalette, palettes, paletteVars } from '../src/palettes.js'
import { jumpTo, pageSections } from '../src/page-sections.js'
import { defaultSettings } from '../src/site-defaults.js'
import { readHistory, transition } from '../src/settings-history.js'

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

// Every pair of text and background the page uses, including hover, buttons and the footer.
const textPairs = [['ink', 'paper'], ['muted', 'paper'], ['muted', 'tint'], ['muted', 'pink'], ['wine', 'paper'],
  ['wine', 'tint'], ['wine', 'pink'], ['bandInk', 'pink'], ['paper', 'wine'], ['paper', 'hover'], ['red', 'paper'],
  ['red', 'tint'], ['social', 'paper']]
const shapePairs = [['focus', 'paper'], ['focus', 'tint'], ['focus', 'pink'], ['field', 'paper'], ['red', 'pink']]

test('every color theme keeps text readable and focus rings and form edges visible', () => {
  assert.equal(Object.keys(palettes).length, 4)
  assert.equal(defaultPalette, 'wine')
  for (const [id, theme] of Object.entries(palettes)) {
    for (const [text, back] of textPairs) {
      assert.ok(contrast(theme[text], theme[back]) >= 4.5, id + ': ' + text + ' on ' + back)
    }
    for (const [shape, back] of shapePairs) {
      assert.ok(contrast(theme[shape], theme[back]) >= 3, id + ': ' + shape + ' on ' + back)
    }
    assert.ok(contrast('#ffffff', theme.wine) >= 4.5 && contrast('#ffffff', theme.red) >= 3, id + ': white icons')
    for (const value of Object.values(theme).slice(1)) assert.match(value, /^#[0-9a-f]{6}$/)
  }
})

test('the stylesheet starts in the original theme and colors come only from theme variables', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  const root = css.slice(css.indexOf(':root {'), css.indexOf('--display:'))
  const declared = Object.fromEntries([...root.matchAll(/(--[a-z-]+):(#[0-9a-f]+);/g)].map(match => [match[1], match[2]]))
  assert.deepEqual(declared, paletteVars('wine'))
  // A backup color inside var() is allowed only if it is the original theme's own value.
  const fallbacks = [...css.matchAll(/var\((--[a-z-]+),(#[0-9a-f]+)\)/g)]
  for (const [, name, value] of fallbacks) assert.equal(value, declared[name], name + ' backup')
  const rest = css.replace(root, '').replace(/var\((--[a-z-]+),#[0-9a-f]+\)/g, 'var($1)')
  for (const value of Object.values(paletteVars('wine'))) {
    assert.ok(!rest.toLowerCase().includes(value), value + ' should use its variable')
  }
  for (const id of Object.keys(palettes)) assert.deepEqual(Object.keys(paletteVars(id)), Object.keys(declared))
})

test('saved looks are checked, and settings from before themes keep the original page', () => {
  const content = structuredClone(defaultContent)
  delete content.look
  assert.deepEqual(validateContent(content).look, defaultContent.look)
  assert.deepEqual(defaultContent.look.sections.map(item => item.id), sectionIds)

  const look = (palette, sections) => validateContent({ ...defaultContent, look: { palette, sections } })
  const ordered = [{ id: 'shop', show: true }, { id: 'about', show: true }, { id: 'classes', show: false },
    { id: 'brands', show: true, color: 'red' }]
  assert.deepEqual(look('matcha', ordered).look, {
    palette: 'matcha', sections: ordered.map(({ id, show }) => ({ id, show })),
  })
  for (const palette of ['pink', '__proto__', 'constructor', '', null]) {
    assert.throws(() => look(palette, defaultContent.look.sections), /color theme/)
  }
  const bad = [
    ordered.slice(1), [...ordered, { id: 'events', show: true }],
    ordered.map(item => item.id === 'brands' ? { ...item, id: 'about' } : item),
    ordered.map(item => item.id === 'about' ? { ...item, show: 'yes' } : item),
    ordered.map(item => item.id === 'about' ? { ...item, id: 'events' } : item),
  ]
  for (const sections of bad) assert.throws(() => look('wine', sections), /section/)
  const onlyShop = sectionIds.map(id => ({ id, show: id === 'shop' }))
  assert.throws(() => look('wine', onlyShop), /Keep Classes, Brand work or About showing/)
})

test('an editor opened before themes keeps the saved colors and sections when it saves', () => {
  const themed = structuredClone(defaultSettings)
  themed.content.look = { palette: 'latte', sections: defaultContent.look.sections.map(item => ({ ...item, show: item.id !== 'shop' })) }
  const current = readHistory({ settings: themed, revision: 4 }, { owner: true })
  const older = structuredClone(defaultSettings)
  delete older.content.look
  older.intro = 'An edit made in an old tab.'
  for (const action of ['draft', 'publish']) {
    const next = transition(current, { action, settings: older, revision: 4, schemaVersion: 2 })
    const saved = action === 'draft' ? next.draft : next.settings
    assert.deepEqual(saved.content.look, themed.content.look)
    assert.equal(saved.intro, 'An edit made in an old tab.')
  }
  const chosen = { ...structuredClone(older), content: { ...older.content, look: defaultContent.look } }
  assert.deepEqual(transition(current, { action: 'publish', settings: chosen, revision: 4, schemaVersion: 2 })
    .settings.content.look, defaultContent.look)
})

test('one list drives the order, the menu, the top buttons and the skip link', () => {
  const sections = (...items) => ({ sections: items.map(item => ({ id: item.replace('-', ''), show: !item.startsWith('-') })) })
  const original = pageSections(defaultContent.look, true)
  assert.deepEqual(original.nav.map(item => item.anchor), ['#sculpt', '#brands', '#about', '#shop'])
  assert.deepEqual(original.main, ['classes', 'brands', 'about'])
  assert.equal(original.footerShop, true)
  assert.deepEqual(original.heroActions.map(item => item.id), ['classes', 'brands'])
  assert.deepEqual(original.skip, { anchor: '#sculpt', label: 'Skip to class bookings' })

  const moved = pageSections(sections('shop', 'brands', 'classes', 'about'), true)
  assert.deepEqual(moved.main, ['shop', 'brands', 'classes', 'about'])
  assert.equal(moved.footerShop, false)
  assert.deepEqual(moved.heroActions.map(item => item.id), ['brands', 'classes'])

  const noClasses = pageSections(sections('-classes', 'about', 'brands', 'shop'), true)
  assert.deepEqual(noClasses.skip, { anchor: '#about', label: 'Skip to content' })
  assert.deepEqual(noClasses.heroActions.map(item => item.id), ['brands'])

  const aboutOnly = pageSections(sections('-classes', '-brands', 'about', '-shop'), true)
  assert.deepEqual(aboutOnly.heroActions, [])
  assert.equal(aboutOnly.showsBrands, false)
  assert.equal(aboutOnly.footerShop, false)
  assert.deepEqual(pageSections(defaultContent.look, false).nav.map(item => item.id), ['classes', 'brands', 'about'])
})

test('a page opened without a bookmark stays put, and a hidden section lands on the contact links', () => {
  const scrolled = []
  const present = new Set(['links', 'about'])
  globalThis.document = {
    getElementById: id => present.has(id) ? { scrollIntoView: options => scrolled.push([id, options.behavior]) } : null,
  }
  try {
    jumpTo('')
    jumpTo('brands', 'instant')
    jumpTo('about')
    jumpTo('gallery')
    assert.deepEqual(scrolled, [['links', 'instant'], ['about', undefined]])
  } finally {
    delete globalThis.document
  }
})

let vite, App
before(async () => {
  vite = await createServer({
    configFile: false, server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true }, appType: 'custom',
  })
  App = (await vite.ssrLoadModule('/src/App.jsx')).default
})
after(async () => { await vite?.close() })

function render(order) {
  const profile = structuredClone(defaultSettings)
  if (order) profile.content.look.sections = order.map(item => ({ id: item.replace('-', ''), show: !item.startsWith('-') }))
  return renderToStaticMarkup(createElement(App, { profile }))
}
const at = (html, text) => {
  assert.ok(html.includes(text), text)
  return html.indexOf(text)
}

test('the page follows the chosen order, and hidden sections leave no links behind', () => {
  const original = render()
  assert.ok(at(original, 'id="sculpt"') < at(original, 'id="brands"'))
  assert.ok(at(original, 'id="brands"') < at(original, 'id="about"'))
  assert.ok(at(original, 'id="about"') < at(original, 'id="links"'))
  assert.ok(at(original, '<footer') < at(original, 'id="shop"'))
  assert.ok(original.includes('class="partners"'))

  const shopFirst = render(['shop', 'about', 'classes', 'brands'])
  assert.ok(at(shopFirst, '<section id="shop"') < at(shopFirst, 'id="about"'))
  assert.ok(at(shopFirst, 'id="about"') < at(shopFirst, 'id="sculpt"'))
  assert.equal(shopFirst.split('id="shop"').length - 1, 1)
  assert.equal(shopFirst.split('ShopMy').length - 1, 1)
  const nav = shopFirst.slice(shopFirst.indexOf('<nav'), shopFirst.indexOf('</nav>'))
  assert.deepEqual([...nav.matchAll(/href="(#[a-z]+)"/g)].map(match => match[1]), ['#shop', '#about', '#sculpt', '#brands'])

  const noBrands = render(['classes', '-brands', 'about', '-shop'])
  for (const gone of ['id="brands"', 'href="#brands"', 'class="partners"', 'id="shop"', 'ShopMy']) {
    assert.ok(!noBrands.includes(gone), gone)
  }
  const before = structuredClone(defaultSettings)
  delete before.content.look
  assert.equal(renderToStaticMarkup(createElement(App, { profile: before, preview: true })), renderToStaticMarkup(createElement(App, { profile: structuredClone(defaultSettings), preview: true })))
  const aboutOnly = render(['-classes', '-brands', 'about', 'shop'])
  assert.ok(!aboutOnly.includes('href="#sculpt"'))
  assert.ok(aboutOnly.includes('<a class="skip" href="#about">Skip to content</a>'))
  assert.ok(aboutOnly.includes('<a class="button" href="#links">'))
})
