import { jsonHeaders, sendJson } from '../server/dashboard.js'
import { readSettings } from '../server/dashboard-settings.js'

export default async function site(req, res) {
  jsonHeaders(res)
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return sendJson(res, 405, { error: 'Use GET to request website content.' })
  }
  try {
    const { settings } = await readSettings()
    if (!settings) return sendJson(res, 200, { settings: null })
    // /api/classes merges public events with the live schedule, excluding hidden classes.
    const { intro, bio, socials, shops, content } = settings
    return sendJson(res, 200, { settings: { intro, bio, socials, shops, content } })
  } catch {
    return sendJson(res, 503, { error: 'Website content is temporarily unavailable.' })
  }
}
