import { isHttps } from './site-links.js'
import { defaultSettings } from './site-defaults.js'
import { validateContent } from './editor-model.js'

export const schemaVersion = 2
export class EditError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value)

export const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

function requireValid(condition, message) {
  if (!condition) throw new EditError(message)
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
    content: checkedContent(input.content),
    intro: text(input.intro, 'the introduction', 260),
    bio: text(input.bio, 'the bio', 1500),
    socials: links(input.socials),
    shops: links(input.shops),
    events: events(input.events),
    overrides: overrides(input.overrides),
  }
}

function checkedContent(content) {
  try { return validateContent(content) }
  catch (err) { throw new EditError(err.message || 'Check the website content.') }
}

// Published fields remain at the top level so older readers can still read
// them. Private history is never part of the editable or public projection.
export function readHistory(row, { owner = false, scheduleOnly = false } = {}) {
  const { settings, revision } = row
  if (!Number.isInteger(revision) || revision < 0) throw new Error('Invalid revision')
  const value = revision === 0 && settings === null ? defaultSettings : settings
  if (!isRecord(value) || (value.schemaVersion !== undefined && value.schemaVersion !== schemaVersion)) {
    throw new Error('Unsupported website settings')
  }
  if (scheduleOnly) return { settings: { events: events(value.events), overrides: overrides(value.overrides) }, revision }
  const live = validateSettings(value.content === undefined && !value.schemaVersion
    ? { ...value, content: defaultSettings.content } : value)
  if (!owner) return { settings: live, revision }
  const history = value.schemaVersion === schemaVersion ? value.history : null
  return {
    settings: live, revision,
    draft: history?.draft ? validateSettings(history.draft) : null,
    previous: history?.previous ? validateSettings(history.previous) : null,
  }
}

export function editorState({ settings, draft, previous, revision }) {
  return { settings: draft ?? settings, hasDraft: !!draft, canRestore: !!previous, revision, schemaVersion }
}

// An editor opened before themes existed sends content without a look.
// Keep the saved one instead of resetting her colors and sections.
function keepLook(settings, current) {
  const content = settings?.content
  if (!isRecord(content) || content.look !== undefined) return settings
  const look = (current.draft ?? current.settings)?.content?.look
  return look ? { ...settings, content: { ...content, look } } : settings
}

export function transition(current, input) {
  if (input.schemaVersion !== schemaVersion) throw new EditError('Reload the editor to use the latest version.', 409)
  if (current.revision !== input.revision) throw new EditError('This site changed in another tab.', 409)
  const next = { ...current, revision: current.revision + 1 }
  switch (input.action) {
    case 'draft':
      next.draft = validateSettings(keepLook(input.settings, current))
      break
    case 'publish':
      next.previous = current.settings
      next.settings = validateSettings(keepLook(input.settings, current))
      next.draft = null
      break
    case 'discard':
      next.draft = null
      break
    case 'restore':
      requireValid(current.previous && !current.draft, 'Discard the draft before restoring a previous version.')
      next.previous = current.settings
      next.settings = current.previous
      break
    default:
      throw new EditError('Choose a valid editor action.')
  }
  return next
}

export function storedRow({ settings, draft, previous, revision }) {
  return { settings: { ...settings, schemaVersion, history: { draft, previous } }, revision }
}
