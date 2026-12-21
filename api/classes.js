import { getClasses } from '../server/classes.js'

export default async function classes(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET')
    return res.end(JSON.stringify({ error: 'Use GET to request the class schedule.' }))
  }

  try {
    const classes = await getClasses()
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600')
    res.end(JSON.stringify({ classes }))
  } catch {
    res.statusCode = 503
    res.end(JSON.stringify({ error: 'The studio schedule is temporarily unavailable.' }))
  }
}
