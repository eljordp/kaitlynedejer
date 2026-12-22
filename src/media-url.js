// Stems come from the validated bundled library.
export function mediaImage(stem) {
  return stem ? '/img/' + encodeURIComponent(stem) + '.jpg' : ''
}
export function mediaVideo(stem) {
  return stem ? '/video/' + encodeURIComponent(stem) + '.mp4' : ''
}
