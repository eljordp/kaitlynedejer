import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { Preview } from './media'
import App from './App.jsx'
import { loadProfile, publicProfile } from './site-profile'

const root = createRoot(document.getElementById('root'))
const review = import.meta.env.EDITOR_REHEARSAL

function render(props) {
  root.render(<StrictMode><App {...props} /></StrictMode>)
}

async function openSite() {
  if (!review) return render({ profile: await loadProfile(window.kaitlynProfile) })
  try {
    render(await (await import('./rehearsal')).rehearsalPage())
  } catch {
    // Even a blocked or corrupt rehearsal store must keep sending disabled.
    render({ profile: publicProfile(null), preview: true })
  }
}

if (['/dashboard', '/dashboard/', '/dashboard.html'].includes(window.location.pathname)) {
  document.title = 'Dashboard | Kaitlyn Edejer'
  const Dashboard = lazy(() => import('./dashboard/Dashboard.jsx'))
  root.render(<StrictMode>
    <Suspense fallback={<p role="status">Opening your dashboard…</p>}><Preview.Provider value={review}><Dashboard /></Preview.Provider></Suspense>
  </StrictMode>)
} else if (window.parent !== window && location.search === '?editor-preview') {
  // The parent sends a public projection after this frame loads. Drafts are
  // never in a URL, publicly cacheable, or available to an unrelated window.
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== location.origin || event.data?.type !== 'kaitlyn-preview') return
    render({ profile: event.data.profile, schedule: event.data.schedule, preview: true })
  })
} else {
  openSite()
}
