import { isHttps } from '../src/site-links.js'

const studioDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' })
// Kaitlyn teaches at two studios on the same booking system. The Mat keeps its plain class IDs,
// so notes and hidden classes saved in the dashboard before the second studio was added still match.
export const studios = {
  mat: { origin: 'https://thematwellness.marianatek.com', location: '48717', region: '48541', instructor: '6139' },
  pink: { origin: 'https://thepinkstudios.marianatek.com', location: '48717', region: '48541', instructor: '6117' },
}

function scheduleUrl(now, studio) {
  const today = studioDate.format(now)
  // Add calendar days to the Pacific date, even when the clocks change.
  const end = new Date(today + 'T00:00:00Z')
  end.setUTCDate(end.getUTCDate() + 32)

  const url = new URL('/api/customer/v1/classes', studio.origin)
  url.search = new URLSearchParams({
    min_start_date: today,
    max_start_date: end.toISOString().slice(0, 10),
    page_size: '500',
    location: studio.location,
    instructor: studio.instructor,
    region: studio.region,
  })
  return url
}

function bookingStatus(status, bookingOpens, now) {
  if (/full|sold out/i.test(status)) return 'full'
  if (/waitlist/i.test(status)) return 'waitlist'
  if (/not open/i.test(status) || Date.parse(bookingOpens) > now) return 'upcoming'
  return 'scheduled'
}

const byStart = (a, b) => Date.parse(a.start) - Date.parse(b.start)

// Studios sometimes put the length in the name ("Restorative Yoga-60 MIN"). Drop it only when it
// repeats the class's real length and a name is left; other numbers and hyphens stay.
export function cleanName(name, minutes) {
  const match = name.match(/^(.*?)\s*[-–—]?\s*(\d+)\s*min\.?\s*$/i)
  if (!match || Number(match[2]) !== minutes || !match[1].trim()) return name.trim()
  return match[1].replace(/[\s\-–—:|]+$/, '').trim() || name.trim()
}

export async function getClasses(now = new Date(), request = fetch, limit = 500, key = 'mat') {
  const studio = studios[key]
  const response = await request(scheduleUrl(now, studio), { signal: AbortSignal.timeout(5000) })
  if (!response.ok) throw new Error('Studio schedule request failed')

  const { results } = await response.json()
  if (!Array.isArray(results)) throw new Error('Invalid studio schedule')

  const classes = []
  for (const item of results) {
    if (String(item?.location?.id) !== studio.location) continue
    if (!Array.isArray(item.instructors) || !item.instructors.some(person => String(person?.id) === studio.instructor)) continue
    if (item.is_cancelled || item.is_canceled || /cancel/i.test(item.status)) continue

    const start = item.start_datetime
    const minutes = Number(item.class_type?.duration)
    if (!item.id || typeof item.name !== 'string' || !item.name.trim()) continue
    if (typeof start !== 'string' || !(Date.parse(start) > now)) continue
    if (!Number.isFinite(minutes) || minutes <= 0) continue
    const booking = item.booking_start_datetime
    const bookingOpens = typeof booking === 'string' && Number.isFinite(Date.parse(booking)) ? booking : null
    classes.push({
      id: key === 'mat' ? String(item.id) : key + '-' + item.id,
      ...(key === 'mat' ? {} : { studio: key, classId: String(item.id) }),
      name: cleanName(item.name, minutes),
      start,
      minutes,
      status: bookingStatus(item.status, bookingOpens, now),
      bookingOpens,
    })
  }
  return classes.sort(byStart).slice(0, limit)
}

// Both studios together, and which ones didn't load. One studio being down still shows the other's classes.
export async function getStudioClasses(now = new Date(), request = fetch, limit = 500) {
  const keys = Object.keys(studios)
  const results = await Promise.allSettled(keys.map(key => getClasses(now, request, limit, key)))
  const missing = keys.filter((_, i) => results[i].status === 'rejected')
  if (missing.length === keys.length) throw new Error('Studio schedules unavailable')
  const classes = results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
  return { classes: classes.sort(byStart).slice(0, limit), missing }
}

export async function getAllClasses(now = new Date(), request = fetch, limit = 500) {
  return (await getStudioClasses(now, request, limit)).classes
}

export function publicClasses(studio, settings, now = Date.now()) {
  const classes = []
  for (const item of studio) {
    const change = settings?.overrides?.[item.id]
    if (change?.hidden || !(Date.parse(item.start) > now)) continue
    // The studio is the only source of booking status, dates and reservation IDs.
    const note = change?.note?.trim()
    classes.push(note ? { ...item, note } : item)
  }
  for (const event of settings?.events ?? []) {
    const { id, name, start, minutes, bookingUrl, location } = event
    if (!(Date.parse(start) > now) || !isHttps(bookingUrl)) continue
    classes.push({ id, name, start, minutes, bookingUrl, location })
  }
  // Every future class and event. The page shows the first eight and a button for the rest.
  return classes.sort(byStart)
}
