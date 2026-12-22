import { isHttps } from '../src/site-links.js'

const studioDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' })
// Kaitlyn teaches at two studios on the same booking system. The Mat keeps its plain class IDs,
// so notes and hidden classes saved in the dashboard before the second studio was added still match.
export const studios = {
  mat: { origin: 'https://thematwellness.marianatek.com', location: '48717', region: '48541', instructor: '6139' },
  pink: { origin: 'https://thepinkstudios.marianatek.com', location: '48717', region: '48541', instructor: '6117', only: /sculpt/i },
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

export async function getClasses(now = new Date(), request = fetch, limit = 6, key = 'mat') {
  const studio = studios[key]
  const response = await request(scheduleUrl(now, studio), { signal: AbortSignal.timeout(5000) })
  if (!response.ok) throw new Error('Studio schedule request failed')

  const { results } = await response.json()
  if (!Array.isArray(results)) throw new Error('Invalid studio schedule')

  const classes = []
  for (const item of results) {
    if (String(item?.location?.id) !== studio.location) continue
    if (!Array.isArray(item.instructors) || !item.instructors.some(person => String(person?.id) === studio.instructor)) continue
    if (studio.only && !studio.only.test(item.class_type?.name ?? item.name)) continue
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
      name: item.name,
      start,
      minutes,
      status: bookingStatus(item.status, bookingOpens, now),
      bookingOpens,
    })
  }
  return classes.sort(byStart).slice(0, limit)
}

// Both studios together. One studio being down still shows the other's classes.
export async function getAllClasses(now = new Date(), request = fetch, limit = 6) {
  const results = await Promise.allSettled(Object.keys(studios).map(key => getClasses(now, request, limit, key)))
  const found = results.filter(result => result.status === 'fulfilled')
  if (!found.length) throw new Error('Studio schedules unavailable')
  return found.flatMap(result => result.value).sort(byStart).slice(0, limit)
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
  return classes.sort(byStart).slice(0, 6)
}
