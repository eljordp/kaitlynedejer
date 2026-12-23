// Media references are opaque library IDs, never URLs or storage paths.
export const isUpload = id => typeof id === 'string' &&
  /^upload-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)

export const mediaLimits = { image: 30_000_000, video: 250_000_000 }
export const formats = {
  image: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' },
  video: { mp4: 'video/mp4', mov: 'video/quicktime' },
}

// iOS may omit a MIME type. This first check is only for the picker and
// transport. The worker identifies and validates the uploaded bytes.
export function uploadInfo({ name, type, size }, kind) {
  if (kind !== 'image' && kind !== 'video') throw new Error('Choose a photo or a video.')
  if (typeof name !== 'string' || !name.trim() || !name.isWellFormed()) throw new Error('Choose a named file.')
  if (!Number.isSafeInteger(size) || size <= 0 || size > mediaLimits[kind]) {
    throw new Error(kind === 'video' ? 'Choose a video up to 250 MB.' : 'Choose a photo up to 30 MB.')
  }
  const types = formats[kind]
  const ext = name.toLowerCase().split('.').pop()
  const mime = type || (Object.hasOwn(types, ext) && types[ext])
  if (!Object.values(types).includes(mime)) {
    throw new Error(kind === 'video' ? 'Choose a MOV or MP4 video.' : 'Choose a JPEG, PNG, HEIC, HEIF or WebP photo.')
  }
  const label = name.split(/[\\/]/).pop().replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
  return { name: (label.slice(-110).toWellFormed() || 'Upload'), kind, type: mime, bytes: size }
}

// Only variants explicitly used on the page are eligible for a public request.
// Choosing a video poster alone never publishes the video or its audio.
export function uploadReferences(content, { publicOnly = false } = {}) {
  // A hidden section keeps its choices in the library and during validation,
  // but cannot make an otherwise private file eligible for public delivery.
  const include = id => !publicOnly || !content.look?.sections?.some(item => item.id === id && !item.show)
  const refs = new Map()
  function add(id, variant) {
    if (!isUpload(id)) return
    if (!refs.has(id)) refs.set(id, new Set())
    refs.get(id).add(variant)
  }
  function card(item, variant = 'video') {
    add(item.image, 'image')
    add(item.video, variant)
  }
  for (const item of content.hero.photos) add(item.image, 'image')
  if (include('about')) for (const item of content.about.photos) add(item.image, 'image')
  if (include('brands')) for (const item of content.brand.posts) card(item)
  if (include('classes')) {
    card(content.classes.sculptMedia)
    card(content.classes.eventMedia, 'silent')
  }
  return refs
}

export function assertReadyUploads(refs, items) {
  const available = new Map(items.filter(item => item.status === 'ready').map(item => [item.id, item.kind]))
  for (const [id, variants] of refs) {
    if (!available.has(id) || ((variants.has('video') || variants.has('silent')) && available.get(id) !== 'video')) {
      throw new Error('This upload isn’t available. Refresh the library and choose a ready file.')
    }
  }
}
