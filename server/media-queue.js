import { send } from '@vercel/queue'
import { isUpload } from '../src/upload-model.js'
import { uuidPattern } from '../src/settings-history.js'
import { sign, matches } from './media-access.js'

// The signed, versioned instruction is the only worker input. There is no
// public upload-completed webhook that accepts a URL or client metadata.
export function job(owner, row) {
  const { id, version } = row
  return { owner, id, version, mac: sign('convert', [owner, id, version]) }
}

export function validJob(message) {
  const { owner, id, version, mac } = message || {}
  return typeof owner === 'string' && uuidPattern.test(owner) && isUpload(id) &&
    Number.isSafeInteger(version) && version > 0 && matches(mac, sign('convert', [owner, id, version]))
}

export async function enqueue(owner, row, delaySeconds = 0) {
  const task = job(owner, row)
  await send('site-media', task, {
    delaySeconds, retentionSeconds: 7200,
    idempotencyKey: task.id + '-' + task.version,
  })
}
