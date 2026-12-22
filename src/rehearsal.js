// Only built for the isolated review URL. No sign-in or write endpoint is
// stubbed on the server. Each browser keeps its own empty rehearsal inbox
// and publishes only to its local copy of this preview.
import { editorState, readHistory, transition, storedRow } from './settings-history'
import { publicProfile } from './site-profile'
import { publicClasses } from './merge-classes'

const key = 'kaitlyn-editor-rehearsal-v2'
const read = () => readHistory(JSON.parse(localStorage.getItem(key)) ?? { revision: 0, settings: null }, { owner: true })

async function calendar() {
  try {
    const r = await fetch('/api/classes', { credentials: 'same-origin', signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw Error()
    const { classes, missing = [] } = await r.json()
    return { classes, missing, studioAvailable: true }
  } catch {
    return { classes: [], missing: ['mat', 'pink'], studioAvailable: false }
  }
}

export async function rehearse(method, body) {
  if (method === 'GET') return {
    ...editorState(read()), ...await calendar(), email: 'Private browser preview', inquiries: [],
  }
  if (method !== 'PUT') throw new Error('Sign-in is disabled on this isolated preview.')
  function save() {
    const next = transition(read(), body)
    localStorage.setItem(key, JSON.stringify(storedRow(next)))
    return editorState(next)
  }
  return navigator.locks ? navigator.locks.request(key, save) : save()
}

export async function rehearsalPage() {
  const { settings } = read()
  const { classes, missing } = await calendar()
  return {
    profile: publicProfile(settings), preview: true,
    schedule: { classes: publicClasses(classes, settings), missing },
  }
}
