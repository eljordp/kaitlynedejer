import { defaultSettings } from '../src/site-defaults.js'
import { isHttps } from '../src/site-links.js'
import { databaseConfigured, databaseRows, isRecord, RequestError } from './dashboard.js'

export const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

function requireValid(condition, message) {
  if (!condition) throw new RequestError(400, message)
}

function text(value, field, max, optional = false) {
  requireValid(typeof value === 'string' && value.length <= max && (optional || value.trim()) &&
    value.isWellFormed() && !value.includes('\0'), 'Check ' + field + ' (up to ' + max + ' characters).')
  return value.trim()
}

function url(value) {
  requireValid(isHttps(value) && value.length <= 1000 && value.isWellFormed() &&
    !/\p{Cc}/u.test(value), 'Use a valid HTTPS link of up to 1,000 characters.')
  return value
}

function links(list) {
  requireValid(Array.isArray(list) && list.length <= 15, 'Each group can have up to 15 links.')
  return list.map(item => ({
    label: text(item?.label, 'the link label', 60),
    url: url(item.url),
  }))
}

function events(list) {
  requireValid(Array.isArray(list) && list.length <= 50, 'You can add up to 50 events.')
  const ids = new Set()
  return list.map(item => {
    requireValid(typeof item?.id === 'string' && uuidPattern.test(item.id) && !ids.has(item.id.toLowerCase()),
      'Each event needs its own ID.')
    ids.add(item.id.toLowerCase())
    const { id, start, minutes } = item
    const instant = new Date(typeof start === 'string' ? start : NaN)
    requireValid(Number.isFinite(instant.getTime()) &&
      (instant.toISOString() === start || instant.toISOString().replace('.000Z', 'Z') === start),
      'Check the event date and time.')
    requireValid(Number.isInteger(minutes) && minutes >= 5 && minutes <= 480,
      'Use a duration between 5 and 480 minutes.')
    return {
      id, name: text(item.name, 'the event name', 100), start: instant.toISOString(), minutes,
      bookingUrl: url(item.bookingUrl), location: text(item.location ?? '', 'the location', 120, true),
    }
  })
}

function overrides(value) {
  requireValid(isRecord(value), 'Check your class changes.')
  return Object.fromEntries(Object.entries(value).map(([id, item]) => {
    requireValid(/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(id) && !Object.hasOwn(Object.prototype, id) &&
      typeof item?.hidden === 'boolean', 'Check your class changes.')
    return [id, { hidden: item.hidden, note: text(item.note, 'the class note', 180, true) }]
  }))
}

// Rebuild every object on both reads and writes. Unknown fields never get published.
export function validateSettings(input) {
  requireValid(isRecord(input), 'Check your site settings.')
  return {
    intro: text(input.intro, 'the introduction', 260),
    bio: text(input.bio, 'the bio', 1500),
    socials: links(input.socials),
    shops: links(input.shops),
    events: events(input.events),
    overrides: overrides(input.overrides),
  }
}

function validRevision(revision) {
  return Number.isInteger(revision) && revision >= 0 && revision <= 2147483647
}

export async function readSettings(ownerId) {
  if (!databaseConfigured()) return { settings: null, revision: 0 }
  const filter = ownerId ? '&owner_id=eq.' + ownerId : ''
  const [row] = await databaseRows('site_settings?id=eq.1&select=settings,revision' + filter)
  if (ownerId && !row) throw new RequestError(401, 'Sign in with the owner account.')
  if (!validRevision(row?.revision)) throw new Error('Missing site settings')
  const initial = row.revision === 0 && row.settings === null
  return { settings: validateSettings(initial ? defaultSettings : row.settings), revision: row.revision }
}

export async function saveSettings(ownerId, input) {
  const { revision } = input
  requireValid(validRevision(revision) && revision < 2147483647, 'Reload the site settings and try again.')
  const settings = validateSettings(input.settings)
  // Compare and increment in one conditional UPDATE. Concurrent editors can't overwrite a newer save.
  const [saved] = await databaseRows(
    'site_settings?id=eq.1&owner_id=eq.' + ownerId + '&revision=eq.' + revision + '&select=revision',
    { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: { settings, revision: revision + 1 } },
  )
  if (!saved) throw new RequestError(409, 'Your website has newer changes. Refresh before saving.')
  if (saved.revision !== revision + 1) throw new Error('Unexpected site revision')
  return { settings, revision: saved.revision }
}
