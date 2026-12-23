import { randomUUID } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getuid } from 'node:process'
import { matches, sign } from './media-access.js'
import { leaseWindow } from './media-jobs.js'

export class WorkerBusy extends Error {}

async function privateDirectory(path) {
  const info = await lstat(path)
  return info.isDirectory() && info.uid === getuid() && (info.mode & 0o777) === 0o700
}

// A timeout can skip finally. Only reclaim our precise, signed attempt after
// the 15-minute lease, longer than the function's 800-second hard limit.
// Never walk tmpdir() or use an upload name, ID or a shared "media-" prefix.
async function recover(slot) {
  if (!await privateDirectory(slot)) throw new WorkerBusy()
  const entries = await readdir(slot)
  if (!entries.length) return
  const [name] = entries
  const match = /^(\d{13})-([a-f0-9-]{36})-([a-f0-9]{64})$/.exec(name)
  if (entries.length !== 1 || !match || Date.now() - Number(match[1]) <= leaseWindow ||
      !matches(match[3], sign('scratch', [match[1], match[2]]))) throw new WorkerBusy()
  const dir = join(slot, name)
  if (!await privateDirectory(dir)) throw new WorkerBusy()
  // Concurrent recoveries can only remove the same expired child. A new
  // holder has a different name, even if this slot was already reused.
  await rm(dir, { recursive: true, force: true })
}

export async function withScratch(work) {
  const slot = join(tmpdir(), 'kaitlynedejer-m2-worker')
  try { await recover(slot) }
  catch (error) { if (error.code !== 'ENOENT') throw error }

  const started = String(Date.now())
  const nonce = randomUUID()
  const name = started + '-' + nonce + '-' + sign('scratch', [started, nonce])
  const pending = await mkdtemp(join(tmpdir(), 'kaitlynedejer-m2-claim-'))
  try {
    // On POSIX, rename installs the nonempty directory atomically only if
    // the slot is absent or empty. This also covers separate Node processes.
    await mkdir(join(pending, name), { mode: 0o700 })
    await rename(pending, slot)
  } catch (error) {
    await rm(pending, { recursive: true, force: true })
    if (['EEXIST', 'ENOTEMPTY'].includes(error.code)) throw new WorkerBusy()
    throw error
  }
  const dir = join(slot, name)
  try { return await work(dir) }
  finally { await rm(dir, { recursive: true, force: true }) }
}
