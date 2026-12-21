const studioDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' })
const locationId = '48717'
const instructorId = '6139'

function scheduleUrl(now) {
  const today = studioDate.format(now)
  // Add calendar days to the Pacific date, even when the clocks change.
  const end = new Date(today + 'T00:00:00Z')
  end.setUTCDate(end.getUTCDate() + 32)

  const url = new URL('https://thematwellness.marianatek.com/api/customer/v1/classes')
  url.search = new URLSearchParams({
    min_start_date: today,
    max_start_date: end.toISOString().slice(0, 10),
    page_size: '500',
    location: locationId,
    instructor: instructorId,
    region: '48541',
  })
  return url
}

function bookingStatus(status, bookingOpens, now) {
  if (/full|sold out/i.test(status)) return 'full'
  if (/waitlist/i.test(status)) return 'waitlist'
  if (/not open/i.test(status) || Date.parse(bookingOpens) > now) return 'upcoming'
  return 'scheduled'
}

export async function getClasses(now = new Date(), request = fetch) {
  const response = await request(scheduleUrl(now), { signal: AbortSignal.timeout(5000) })
  if (!response.ok) throw new Error('Studio schedule request failed')

  const { results } = await response.json()
  if (!Array.isArray(results)) throw new Error('Invalid studio schedule')

  const classes = []
  for (const item of results) {
    if (String(item?.location?.id) !== locationId) continue
    if (!item.instructors?.some(person => String(person?.id) === instructorId)) continue
    if (item.is_cancelled || /cancel/i.test(item.status)) continue

    const start = item.start_datetime
    const minutes = Number(item.class_type?.duration)
    if (!item.id || typeof item.name !== 'string' || !item.name.trim()) continue
    if (typeof start !== 'string' || !(Date.parse(start) > now)) continue
    if (!Number.isFinite(minutes) || minutes <= 0) continue
    const booking = item.booking_start_datetime
    const bookingOpens = typeof booking === 'string' && Number.isFinite(Date.parse(booking)) ? booking : null
    classes.push({
      id: String(item.id),
      name: item.name,
      start,
      minutes,
      status: bookingStatus(item.status, bookingOpens, now),
      bookingOpens,
    })
  }
  return classes.sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).slice(0, 6)
}
