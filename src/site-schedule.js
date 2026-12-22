import { isHttps } from './site-links.js'

// Both the shared cache and a visitor's open tab should refresh by the next
// class start or booking window. The studio still decides when booking is open.
export function refreshDelay(classes, now = Date.now()) {
  let delay = 120_000
  for (const item of classes) {
    delay = Math.min(delay, Date.parse(item.start) - now)
    const opens = Date.parse(item.bookingOpens)
    if (item.status === 'upcoming' && opens > now) delay = Math.min(delay, opens - now)
  }
  return Math.max(0, delay)
}

export function visibleClasses(rows, now = Date.now()) {
  if (!Array.isArray(rows)) return []
  return rows.filter(item => item?.id && typeof item.name === 'string' && Date.parse(item.start) > now
    && !/cancel/i.test(item.status) && !item.is_cancelled && !item.is_canceled
    && (!('bookingUrl' in item) || isHttps(item.bookingUrl)))
    .map(item => item.bookingOpens && !(Date.parse(item.bookingOpens) > now)
      ? { ...item, bookingOpens: null } : item)
}

export function watchSchedule(onChange) {
  let rows = []
  let missing = []
  let controller
  let timer
  let due = 0
  let disposed = false
  async function refresh() {
    if (document.hidden || controller) return
    clearTimeout(timer)
    // Drop expired classes immediately, even if the next request is slow.
    if (rows.length) onChange(visibleClasses(rows), missing)
    controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10_000)
    try {
      const response = await fetch('/api/classes', { signal: controller.signal, credentials: 'omit' })
      if (!response.ok) throw new Error('Schedule unavailable')
      const body = await response.json()
      rows = body.classes
      // Studios that didn't load this time, e.g. ['pink'].
      missing = Array.isArray(body.missing) ? body.missing : []
    } catch {
      rows = []
      missing = []
    } finally {
      clearTimeout(timeout)
      controller = null
    }
    if (disposed) return
    const now = Date.now()
    rows = visibleClasses(rows, now)
    onChange(rows, missing)
    const delay = refreshDelay(rows, now)
    due = now + delay
    timer = setTimeout(refresh, delay)
  }

  function resume() {
    if (Date.now() >= due) refresh()
  }
  refresh()
  document.addEventListener('visibilitychange', resume)
  return () => {
    disposed = true
    controller?.abort()
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', resume)
  }
}
