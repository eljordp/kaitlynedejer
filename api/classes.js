import { getStudioClasses, publicClasses, studios } from '../server/classes.js'
import { readSettings } from '../server/dashboard-settings.js'
import { refreshDelay } from '../src/site-schedule.js'

export default async function classes(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET')
    return res.end(JSON.stringify({ error: 'Use GET to request the class schedule.' }))
  }

  try {
    // Load the full lookahead before hiding classes and adding one-off events.
    // A studio outage needn't take down independently booked events.
    const [studio, { settings }] = await Promise.all([
      getStudioClasses(new Date(), fetch, 500).catch(() => null),
      readSettings(undefined, { scheduleOnly: true }),
    ])
    const classes = publicClasses(studio?.classes ?? [], settings)
    if (!studio && !classes.length) throw new Error('No schedule available')
    // Name any studio that didn't load, so the page can point to its own calendar.
    const missing = studio ? studio.missing : Object.keys(studios)
    const seconds = Math.floor(refreshDelay(classes) / 1000)
    if (studio && !missing.length && seconds > 0) res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=' + seconds)
    res.end(JSON.stringify(missing.length ? { classes, missing } : { classes }))
  } catch {
    res.statusCode = 503
    res.end(JSON.stringify({ error: 'The studio schedule is temporarily unavailable.' }))
  }
}
