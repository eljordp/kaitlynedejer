import { assertReadyUploads, uploadReferences } from '../src/upload-model.js'
import { EditError, readHistory, transition, storedRow, editorState } from '../src/settings-history.js'
import { databaseConfigured, databaseRows, RequestError } from './dashboard.js'
export { uuidPattern, validateSettings } from '../src/settings-history.js'

export async function readSettings(ownerId, { scheduleOnly = false } = {}) {
  if (!databaseConfigured()) return { settings: null, revision: 0 }
  const filter = ownerId ? '&owner_id=eq.' + ownerId : ''
  const [row] = await databaseRows('site_settings?id=eq.1&select=settings,revision' + filter)
  if (ownerId && !row) throw new RequestError(401, 'Sign in with the owner account.')
  if (!row) throw new Error('Missing site settings')
  return readHistory(row, { owner: !!ownerId, scheduleOnly })
}

export async function saveSettings(ownerId, input) {
  const { revision } = input
  if (!Number.isInteger(revision) || revision < 0 || revision >= 2147483647) {
    throw new RequestError(400, 'Reload the site settings and try again.')
  }
  const current = await readSettings(ownerId)
  let next
  try { next = transition(current, input) }
  catch (error) {
    if (error instanceof EditError) throw new RequestError(error.status, error.message)
    throw error
  }
  // Validate new references against this pinned owner's ready records before
  // touching the settings row. A forged, failed or pending ID cannot go live.
  if (input.action !== 'discard') {
    const refs = uploadReferences((next.draft ?? next.settings).content)
    if (refs.size) {
      const { listRecords } = await import('./media-records.js')
      const items = await listRecords(ownerId)
      try { assertReadyUploads(refs, items) }
      catch (error) { throw new RequestError(400, error.message) }
    }
  }
  // One conditional update changes the live snapshot, its private draft, and
  // the rollback target together. A concurrent save always loses the race.
  const [saved] = await databaseRows(
    'site_settings?id=eq.1&owner_id=eq.' + ownerId + '&revision=eq.' + revision + '&select=revision',
    { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: storedRow(next) },
  )
  if (!saved) throw new RequestError(409, 'Your website has newer changes. Refresh before saving.')
  if (saved.revision !== next.revision) throw new Error('Unexpected site revision')
  return editorState(next)
}
