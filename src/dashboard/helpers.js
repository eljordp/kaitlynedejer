const timeZone = 'America/Los_Angeles'
const localDate = new Intl.DateTimeFormat('en-US', {
  timeZone, month: 'short', day: 'numeric', year: 'numeric',
})
const localTime = new Intl.DateTimeFormat('en-US', {
  timeZone, hour: 'numeric', minute: '2-digit',
})
const eventInput = new Intl.DateTimeFormat('en-US', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
})

export function dateTime(value) {
  const date = new Date(value)
  return localDate.format(date) + ' at ' + localTime.format(date)
}

// A datetime-local input stores wall time without the visitor’s timezone.
export function pacificInput(value) {
  const parts = Object.fromEntries(eventInput.formatToParts(new Date(value)).map(p => [p.type, p.value]))
  return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute
}

export function pacificStart(value, original) {
  if (original && pacificInput(original) === value) return original
  const time = Date.parse(value + 'Z')
  if (!Number.isFinite(time)) return null
  // California uses PDT and PST. Round-trip both offsets to reject skipped
  // spring times and choose the first occurrence of a repeated fall time.
  for (const offset of [7, 8]) {
    const iso = new Date(time + offset * 3600000).toISOString()
    if (pacificInput(iso) === value) return iso
  }
  return null
}

export function setOverride(overrides, id, changes) {
  const next = { ...overrides }
  const item = { hidden: false, note: '', ...next[id], ...changes }
  if (item.hidden || item.note) next[id] = item
  else delete next[id]
  return next
}

export { isHttps } from '../site-links.js'

export async function manage(method, body, signal) {
  if (import.meta.env?.EDITOR_REHEARSAL) {
    const { rehearse } = await import('../rehearsal')
    return rehearse(method, body)
  }
  const timeout = AbortSignal.timeout?.(30000)
  const response = await fetch('/api/manage', {
    method,
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    signal: signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal || timeout,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => {
    throw new Error('Couldn’t reach the dashboard. Check your connection and try again.')
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data || (method === 'POST' ? !data.ok : !data.settings)) {
    const error = new Error(data?.error || 'The dashboard didn’t respond. Please try again.')
    error.status = response.status
    throw error
  }
  return data
}
