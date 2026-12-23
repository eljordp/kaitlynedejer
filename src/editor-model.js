// The dashboard and server share this catalogue. Settings hold keys, never paths or upload URLs.
import { brands, eventMedia, links, samples, sculptMedia, services, stats, topPosts } from './content.js'
import { isUpload } from './upload-model.js'
import { isHttps } from './site-links.js'
import { defaultPalette, palettes } from './palettes.js'

const clips = [sculptMedia.video, eventMedia.video, ...samples.map(item => item.video),
  ...topPosts.map(item => item.video).filter(Boolean)]
const images = ['kaitlyn-sculpt', 'sculpt-headset', 'sculpt-weights', 'profile',
  ...Array.from({ length: 8 }, (_, i) => 'gallery-' + (i + 1)), 'jollibee-reel', 'sf-reel', ...clips]

export function mediaOptions(items = []) {
  const ready = items.filter(item => item.status === 'ready' && isUpload(item.id))
  return {
    image: [...ready.map(item => item.id), ...images],
    video: [...ready.filter(item => item.kind === 'video').map(item => item.id), ...clips],
  }
}

export const limits = {
  hero: 8, about: 2, selected: 8, mostViewed: 15, partners: 40, places: 24,
  partner: 60, place: 120, caption: 18, alt: 160, metric: 60,
}

function check(valid, message) {
  if (!valid) throw new Error(message)
}

// Parse decimal suffixes with digits, so a rounded float never changes a ranking.
export function parseViews(value) {
  const message = 'Enter a whole view count, like 32,100,000 or 32.1M.'
  let total = value
  if (typeof value === 'string') {
    check(value.length <= 20, message)
    const raw = value.trim()
    const short = /^(\d+)(?:\.(\d+))?([KMB])$/i.exec(raw)
    if (short) {
      const decimal = short[2] || ''
      const digits = { K: 3, M: 6, B: 9 }[short[3].toUpperCase()]
      check(decimal.length <= digits, message)
      total = Number(short[1] + decimal.padEnd(digits, '0'))
    } else {
      check(/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw), message)
      total = Number(raw.replaceAll(',', ''))
    }
  }
  check(Number.isSafeInteger(total) && total >= 0 && total < 1e12, message)
  return total
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
export function formatViews(value) {
  return compact.format(value)
}

const initialPosts = [...samples, ...topPosts].map(post => ({
  id: post.video || post.url.split('/').filter(Boolean).at(-1),
  title: post.title, label: post.label || post.where, platform: post.where || 'TikTok',
  views: parseViews(post.views), url: post.url, video: post.video || '', image: post.image || post.video || '',
}))

function photo(image, alt, caption = '') {
  return { id: image, image, alt, caption, x: 50, y: 50 }
}

// The movable parts of the page. The top of the page and the contact footer stay fixed.
export const sectionIds = ['classes', 'brands', 'about', 'shop']

export const defaultContent = {
  hero: {
    location: 'San Francisco Bay Area', firstName: 'Kaitlyn', lastName: 'Edejer',
    classLabel: 'Book a class', brandLabel: 'Work with me', partnersLabel: 'Past partners', linksLabel: 'All links',
    photos: [
      photo('kaitlyn-sculpt', 'Kaitlyn holding her rolled-up yoga mat', 'studio days'),
      photo('gallery-1', 'Kaitlyn in pink by the Golden Gate Bridge', 'my city'),
      photo('sculpt-headset', 'Kaitlyn teaching class with a headset mic', 'teaching mode'),
      photo('gallery-3', 'Kaitlyn in a pink shirt and sunglasses', 'off duty'),
      photo('gallery-2', 'Kaitlyn in a red sweatshirt with a green drink', 'weekend fit'),
      photo('gallery-7', 'Kaitlyn at a sidewalk café', 'matcha break'),
    ],
  },
  about: {
    heading: 'Hi, I’m KK.',
    collectiveText: 'I also run Kaitlyn Edejer Collective, where I help brands plan their social content and create videos and photos for their own channels.',
    collectiveLabel: 'Visit the Collective', collectiveUrl: links.collective,
    photos: [
      photo('gallery-5', 'Kaitlyn on a neighborhood street in San Francisco'),
      photo('gallery-8', 'Morning matcha at home'),
    ],
  },
  classes: {
    heading: 'Sculpt with me',
    intro: 'From taking to teaching! My Yoga Sculpt classes bring sweaty movement you’ll love, feel-good energy & a little healing. Find me at The Mat in Vallejo as KK Edejer and at The Pink Room in Vacaville. For a slower pace, I also teach Restorative Yoga at The Pink Room.',
    matLabel: 'The Mat · 8332 Bennington Ct, Vallejo, CA', matUrl: links.directions,
    pinkLabel: 'The Pink Room · 104 Browns Valley Pkwy, Vacaville, CA', pinkUrl: links.pinkDirections,
    firstVisit: 'Create your studio account before class and arrive 10–15 minutes early. Bring water and a towel to cover your mat. Your first mat rental at The Mat is free.',
    policiesUrl: links.policies, handle: '@sculptwithkaitlyn', sculptIG: links.sculptIG, sculptTT: links.sculptTT,
    privateTitle: 'Private Sculpt classes',
    privateText: 'Customizable to your event, and perfect for groups, celebrations and wellness events.',
    placesIntro: 'I’ve taught Sculpt at',
    places: ['Six Flags Discovery Kingdom', 'Erosion in St. Helena (twice!)', 'The Hot Spot', 'Ninth Street Park and PhotoEuphoria in Benicia', 'One Lake in Fairfield', 'Pink Door in Vacaville', 'Sweetheart Sips in Napa', 'parks in San Francisco and Walnut Creek'],
    requestPrefix: 'Private class?', requestLabel: 'Request a date', requestUrl: links.events,
    sculptMedia: { ...sculptMedia }, eventMedia: { ...eventMedia, alt: 'A private Sculpt class' },
  },
  brand: {
    heading: 'Work with me', selectedHeading: 'Selected work', topHeading: 'More of my most viewed',
    inquiryLabel: 'Start a brand inquiry', posts: initialPosts,
    selected: initialPosts.slice(0, samples.length).map(post => post.id),
    mostViewed: initialPosts.slice(samples.length).map(post => post.id),
    partners: [...brands], services: services.map(({ id, title, text }) => ({ id, title, text })),
    stats: { checked: stats.checked, items: stats.items.map(pair => [...pair]) },
  },
  notes: {
    tap: 'tap me!', most: 'my most viewed ever!', mostId: initialPosts[0].id,
    watch: 'tap any to watch', swipe: 'swipe up for more', scroll: 'scroll for more',
  },
  footer: {
    contactLabel: 'Get in touch', personalLabel: 'Personal & UGC', sponsoredLabel: 'Sponsored posts',
    privateLabel: 'Private events', instagramLabel: 'Sculpt Instagram', tiktokLabel: 'Sculpt TikTok',
    socialLabel: 'Find me', shopLabel: 'Shop my picks', copyright: 'Kaitlyn Edejer',
  },
  look: {
    palette: defaultPalette,
    sections: sectionIds.map(id => ({ id, show: true })),
  },
}

export function brandLists(brand) {
  const records = new Map(brand.posts.map(post => [post.id, post]))
  const ranked = (a, b) => b.views - a.views
  return {
    selected: brand.selected.map(id => records.get(id)),
    mostViewed: brand.mostViewed.map(id => records.get(id)).sort(ranked),
    feed: brand.posts.filter(item => item.video).sort(ranked),
  }
}

// Label, character limit and optional input type. The same constraints drive the editor.
export const fields = {
  hero: {
    location: ['Location', 64], firstName: ['First name', 20], lastName: ['Last name', 20],
    classLabel: ['Class button', 30], brandLabel: ['Brand work button', 30],
    partnersLabel: ['Partners heading', 30], linksLabel: ['All links button', 30],
  },
  about: {
    heading: ['About heading', 60], collectiveText: ['Collective paragraph', 600, 'paragraph'],
    collectiveLabel: ['Collective link label', 40], collectiveUrl: ['Collective website', 1000, 'url'],
  },
  classes: {
    heading: ['Classes heading', 60], intro: ['Sculpt introduction', 1000, 'paragraph'],
    matLabel: ['The Mat address', 120], matUrl: ['The Mat directions', 1000, 'url'],
    pinkLabel: ['The Pink Room address', 120], pinkUrl: ['The Pink Room directions', 1000, 'url'],
    firstVisit: ['First visit instructions', 700, 'paragraph'], policiesUrl: ['The Mat policies', 1000, 'url'],
    handle: ['Instagram handle', 40], sculptIG: ['Instructor Instagram', 1000, 'url'], sculptTT: ['Instructor TikTok', 1000, 'url'],
    privateTitle: ['Private class heading', 60], privateText: ['Private class description', 700, 'paragraph'],
    placesIntro: ['Places introduction', 80, 'optional'], requestPrefix: ['Before the request button', 36, 'optional'],
    requestLabel: ['Request button', 36], requestUrl: ['Private class request link', 1000, 'url'],
  },
  brand: {
    heading: ['Brand work heading', 60], selectedHeading: ['Selected work heading', 48],
    topHeading: ['Most viewed heading', 48], inquiryLabel: ['Inquiry button', 40],
  },
  service: { title: ['Service title', 60], text: ['Service description', 500, 'paragraph'] },
  post: {
    title: ['Brand or post title', 90], label: ['Post label', 60], platform: ['Platform', 24],
    url: ['Original post link', 1000, 'url'],
  },
  notes: {
    tap: ['Cover stack', 18, 'optional'], most: ['Featured post', 30, 'optional'],
    watch: ['Most viewed list', 24, 'optional'], swipe: ['Swipe hint on phones', 26, 'optional'],
    scroll: ['Scroll hint on computers', 26, 'optional'],
  },
  footer: {
    contactLabel: ['Contact heading', 36], personalLabel: ['Personal email label', 36],
    sponsoredLabel: ['Sponsored email label', 36], privateLabel: ['Private events link label', 36],
    instagramLabel: ['Sculpt Instagram label', 36], tiktokLabel: ['Sculpt TikTok label', 36],
    socialLabel: ['Social links heading', 36], shopLabel: ['Shop heading', 36], copyright: ['Copyright name', 70],
  },
}

function text(value, label, max, type) {
  check(typeof value === 'string' && value.length <= max && (type === 'optional' || value.trim()) &&
    !/[\p{Cs}\p{Cc}]/u.test(type === 'paragraph' ? value.replace(/[\r\n]/g, '') : value),
  'Check “' + label + '” (up to ' + max + ' characters).')
  const result = value.trim()
  if (type === 'url') check(isHttps(result) && !/^https:\/\/[/?#]/i.test(result), 'Use a valid HTTPS link for “' + label + '”.')
  return result
}

function cleanFields(item, group) {
  return Object.fromEntries(Object.entries(fields[group]).map(([key, definition]) =>
    [key, text(item?.[key], ...definition)]))
}

function list(items, label, max, min = 0) {
  check(Array.isArray(items) && items.length <= max && items.length >= min,
    'Keep ' + (min === max ? max : min + ' to ' + max) + ' ' + label + '.')
  return items
}

function checkId(id, used, label) {
  check(typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id) && !used.has(id),
    'Each ' + label + ' needs a unique ID.')
  used.add(id)
  return id
}

function cleanPhotos(items, group, media) {
  const used = new Set()
  return list(items, group === 'hero' ? 'cover photos' : 'About photos', limits[group], group === 'hero' ? 1 : 0)
    .map(item => {
      const id = checkId(item?.id, used, 'photo')
      const { image, x, y } = item
      check(isUpload(image) || media.image.includes(image), 'Choose a photo from the library.')
      check([x, y].every(n => Number.isInteger(n) && n >= 0 && n <= 100), 'Choose a focal point within the photo.')
      return { id, image, alt: text(item.alt, 'Photo description', limits.alt),
        caption: text(item.caption, 'Caption', limits.caption, 'optional'), x, y }
    })
}

function cleanMedia(item, media) {
  const { video, image } = item || {}
  check(video === '' || isUpload(video) || media.video.includes(video), 'Choose a video from the library.')
  check((image === '' && !video) || isUpload(image) || media.image.includes(image), 'Choose a cover from the library.')
  return { video, image }
}

function postIds(ids, max, name, used) {
  list(ids, name + ' posts', max)
  check(new Set(ids).size === ids.length && ids.every(id => used.has(id)), 'Check the posts in ' + name + '.')
  return [...ids]
}

export function validatePost(item, media) {
  return {
    id: item.id, ...cleanFields(item, 'post'), views: parseViews(item.views),
    ...cleanMedia(item, media),
  }
}

function validateBrand(brand, media) {
  const used = new Set()
  const posts = list(brand.posts, 'posts', limits.selected + limits.mostViewed).map(item => {
    checkId(item?.id, used, 'post')
    return validatePost(item, media)
  })
  const selected = postIds(brand.selected, limits.selected, 'Selected work', used)
  const mostViewed = postIds(brand.mostViewed, limits.mostViewed, 'Most viewed', used)
  for (const post of posts) {
    check(selected.includes(post.id) || mostViewed.includes(post.id), 'Choose a list for “' + post.title + '”.')
    check(!selected.includes(post.id) || post.image, 'Choose a cover for “' + post.title + '”.')
  }
  const items = list(brand.stats?.items, 'highlights', 3, 3).map(item => {
    const [amount, label] = list(item, 'fields per highlight', 2, 2)
    const total = parseViews(amount)
    // Compact only exact tenths. Never replace a manual highlight with a rounded estimate.
    const scale = [1e9, 1e6, 1e3].find(unit => total >= unit)
    const exact = scale && total % (scale / 10) === 0 ? formatViews(total) : String(total)
    return [exact, text(label, 'Highlight label', limits.metric)]
  })
  const serviceCards = list(brand.services, 'services', services.length, services.length).map((item, i) => {
    check(item?.id === services[i].id, 'Keep the four original service IDs in order.')
    return { id: item.id, ...cleanFields(item, 'service') }
  })
  return {
    ...cleanFields(brand, 'brand'), posts, selected, mostViewed,
    partners: list(brand.partners, 'partners', limits.partners).map(name => text(name, 'Partner name', limits.partner)),
    services: serviceCards, stats: { checked: text(brand.stats.checked, 'Counts checked', 100), items },
  }
}

// Settings saved before themes existed have no look, so they keep today's page.
function validateLook(look = defaultContent.look) {
  check(typeof look?.palette === 'string' && Object.hasOwn(palettes, look.palette), 'Choose one of the color themes.')
  const sections = list(look.sections, 'sections', sectionIds.length, sectionIds.length)
  check(sections.every(item => typeof item?.show === 'boolean' && sectionIds.includes(item.id)) &&
    new Set(sections.map(item => item.id)).size === sectionIds.length, 'Check the section order.')
  check(sections.some(item => item.show && item.id !== 'shop'), 'Keep Classes, Brand work or About showing.')
  return { palette: look.palette, sections: sections.map(({ id, show }) => ({ id, show })) }
}

export function validateContent(value) {
  const media = mediaOptions()
  const { hero, about, classes, brand, notes, footer, look } = value || {}
  const cleanBrand = validateBrand(brand || {}, media)
  check(notes?.mostId === '' || cleanBrand.selected.includes(notes?.mostId), 'Pick a Selected work post for the handwritten note.')
  function classSlot(item) {
    const pair = cleanMedia(item, media)
    return { ...pair, alt: text(item.alt, 'Class media description', limits.alt, pair.image ? undefined : 'optional') }
  }
  return {
    hero: { ...cleanFields(hero, 'hero'), photos: cleanPhotos(hero.photos, 'hero', media) },
    about: { ...cleanFields(about, 'about'), photos: cleanPhotos(about.photos, 'about', media) },
    classes: {
      ...cleanFields(classes, 'classes'),
      places: list(classes.places, 'places', limits.places).map(place => text(place, 'Place', limits.place)),
      sculptMedia: classSlot(classes.sculptMedia), eventMedia: classSlot(classes.eventMedia),
    },
    brand: cleanBrand, notes: { ...cleanFields(notes, 'notes'), mostId: notes.mostId }, footer: cleanFields(footer, 'footer'),
    look: validateLook(look),
  }
}
