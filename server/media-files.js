import { folder } from './media-access.js'

export const variantType = variant => ['video', 'silent'].includes(variant) ? 'video/mp4' : 'image/jpeg'

export function outputKey(owner, row, variant) {
  if (!['thumb', 'image', 'video', 'silent'].includes(variant) || !Number.isSafeInteger(row.outputVersion)) {
    throw new Error('Invalid media variant')
  }
  const file = variant === 'silent' && !row.audio ? 'video' : variant
  return folder(owner, row.id) + 'web-' + row.outputVersion + '/' + file +
    (variantType(file) === 'image/jpeg' ? '.jpg' : '.mp4')
}

// Safari probes with bytes=0-1, then requests further ranges. Never forward
// arbitrary request headers or multipart ranges to private storage.
export function byteRange(value, size) {
  if (!value) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!match || (!match[1] && !match[2])) return false
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (!Number.isSafeInteger(start) || start > end || start < 0) return false
  return { start, end }
}
