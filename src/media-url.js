import { isUpload } from './upload-model.js'

function source(stem, variant, ext) {
  if (!stem) return ''
  if (!isUpload(stem)) return (ext === 'jpg' ? '/img/' : '/video/') + encodeURIComponent(stem) + '.' + ext
  const privateView = import.meta.env?.EDITOR_REHEARSAL ||
    (typeof location !== 'undefined' && (location.pathname.startsWith('/dashboard') ||
      (location.search === '?editor-preview' && window.parent !== window)))
  return '/api/asset?id=' + stem + '&variant=' + variant + (privateView ? '&draft=1' : '')
}

export const mediaImage = stem => source(stem, 'image', 'jpg')
export const mediaThumb = stem => source(stem, 'thumb', 'jpg')
export const mediaVideo = (stem, silent = false) => source(stem, silent ? 'silent' : 'video', 'mp4')
