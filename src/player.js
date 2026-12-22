import { mediaVideo } from './media-url.js'

// One shared <video> moves from slide to slide. Phones allow sound on it once a tap has
// started it, so the first play happens inside the tap itself (see watch()).
let shared = null
export function player() {
  if (!shared) {
    shared = document.createElement('video')
    shared.playsInline = true
    shared.loop = true
    shared.preload = 'auto'
    shared.setAttribute('playsinline', '')
  }
  return shared
}
export const file = item => mediaVideo(item.video)

// Call from the tap that opens the viewer, before rendering it.
export function watch(item) {
  const video = player()
  video.src = file(item)
  video.muted = false
  video.play().catch(() => {})
}

