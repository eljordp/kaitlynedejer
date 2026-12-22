import { isHttps } from './site-links.js'

const byStart = (a, b) => Date.parse(a.start) - Date.parse(b.start)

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
