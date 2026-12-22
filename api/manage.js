import { editorState } from '../src/settings-history.js'
import { env } from 'node:process'
import { getStudioClasses } from '../server/classes.js'
import { adminEmail, authenticatedOwner, handleSignIn } from '../server/dashboard-auth.js'
import { readSettings, saveSettings } from '../server/dashboard-settings.js'
import {
  checkOrigin, databaseConfigured, databaseRows, jsonHeaders, readJson, RequestError, sendJson,
} from '../server/dashboard.js'

async function dashboard(ownerId) {
  // Fetch the inbox only after both Auth and the pinned owner ID have matched.
  const state = editorState(await readSettings(ownerId))
  const [inquiries, studio] = await Promise.all([
    databaseRows('inquiries?select=id,created_at,person,brand,email,service,details,timeline,budget&order=created_at.desc&limit=100'),
    getStudioClasses(new Date(), fetch, 500).catch(() => null),
  ])
  return {
    email: adminEmail(), ...state, inquiries, classes: studio?.classes ?? [], missing: studio?.missing ?? ['mat', 'pink'], studioAvailable: studio !== null,
  }
}

export default async function manage(req, res) {
  jsonHeaders(res)
  if (!['GET', 'POST', 'PUT'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PUT')
    return sendJson(res, 405, { error: 'Unsupported dashboard request.' })
  }
  try {
    checkOrigin(req)
    if (!databaseConfigured() || !env.SUPABASE_ANON_KEY?.trim() || !adminEmail()) {
      throw new RequestError(503, 'The dashboard has not been configured yet.')
    }
    if (req.method === 'POST') {
      await handleSignIn(req, res, await readJson(req, 2048))
      return sendJson(res, 200, { ok: true })
    }
    const input = req.method === 'PUT' ? await readJson(req, 512 * 1024) : null
    const ownerId = await authenticatedOwner(req)
    const result = input ? await saveSettings(ownerId, input) : await dashboard(ownerId)
    return sendJson(res, 200, result)
  } catch (error) {
    if (error instanceof RequestError) return sendJson(res, error.status, { error: error.message })
    return sendJson(res, 503, { error: 'The dashboard is temporarily unavailable. Please try again.' })
  }
}
