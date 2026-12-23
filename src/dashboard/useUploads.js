import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import { createLibrary } from './upload-library'

export const UploadContext = createContext(null)
export const useUploads = () => useContext(UploadContext)

export function useUploadLibrary(enabled) {
  const [library] = useState(createLibrary)
  const state = useSyncExternalStore(library.subscribe, library.getSnapshot)
  const uploading = state.items.some(item => item.status === 'uploading')
  const working = uploading || state.items.some(item => ['queued', 'processing'].includes(item.status))

  useEffect(() => {
    if (!enabled) return
    const refresh = () => { if (!document.hidden) void library.refresh() }
    const start = setTimeout(refresh, 0)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(start)
      document.removeEventListener('visibilitychange', refresh)
      library.stop()
    }
  }, [library, enabled])

  useEffect(() => {
    if (!enabled || !working) return
    const timer = setTimeout(() => { if (!document.hidden) void library.refresh() }, state.error ? 8000 : 3200)
    return () => clearTimeout(timer)
  }, [enabled, library, working, state])

  useEffect(() => {
    if (!enabled || !uploading) return
    const warn = event => { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [uploading, enabled])

  return { ...state, thumbnail: library.thumbnail, refresh: library.refresh, add: library.add, cancel: library.cancel, retry: library.retry }
}
