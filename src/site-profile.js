import { useEffect, useState } from 'react'
import { defaultSettings } from './site-defaults.js'
import { isHttps } from './site-links.js'

const hasText = value => typeof value === 'string' && value.trim().length > 0

function linksOrDefault(links, fallback) {
  if (!Array.isArray(links)) return fallback
  // An empty list deliberately hides its section.
  return links.every(item => hasText(item?.label) && isHttps(item.url)) ? links : fallback
}

export function publicProfile(settings) {
  return {
    intro: hasText(settings?.intro) ? settings.intro : defaultSettings.intro,
    bio: hasText(settings?.bio) ? settings.bio : defaultSettings.bio,
    socials: linksOrDefault(settings?.socials, defaultSettings.socials),
    shops: linksOrDefault(settings?.shops, defaultSettings.shops),
  }
}

export function useSiteSettings() {
  const [profile, setProfile] = useState(defaultSettings)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/site', { signal: controller.signal, credentials: 'omit' })
        if (!response.ok) return
        const data = await response.json()
        if (data?.settings && !controller.signal.aborted) setProfile(publicProfile(data.settings))
      } catch {
        // A static preview or unavailable settings store keeps the bundled profile.
      }
    }
    load()
    return () => controller.abort()
  }, [])
  return profile
}
