import { defaultSettings } from './site-defaults.js'
import { isHttps } from './site-links.js'
import { validateContent } from './editor-model.js'

const hasText = value => typeof value === 'string' && value.trim().length > 0

function linksOrDefault(links, fallback) {
  if (!Array.isArray(links)) return fallback
  return links.every(item => hasText(item?.label) && isHttps(item.url))
    ? links.map(({ label, url }) => ({ label, url })) : fallback
}

// A preview receives the same public projection as a visitor. Never pass
// edit history, unpublished notes, sign-in state or inquiries to the frame.
export function publicProfile(settings) {
  return {
    intro: hasText(settings?.intro) ? settings.intro : defaultSettings.intro,
    bio: hasText(settings?.bio) ? settings.bio : defaultSettings.bio,
    socials: linksOrDefault(settings?.socials, defaultSettings.socials),
    shops: linksOrDefault(settings?.shops, defaultSettings.shops),
    content: settings?.content ? validateContent(settings.content) : defaultSettings.content,
  }
}

export async function loadProfile(started) {
  const response = await (started ?? fetch('/api/site', {
    cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(8500),
  }))
  if (!response?.ok) throw new Error('Content unavailable')
  const { settings } = await response.json()
  return publicProfile(settings)
}
