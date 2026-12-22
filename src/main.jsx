import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { ExternalLink, Preview } from './media'
import { links } from './content'
import App from './App.jsx'
import { loadProfile } from './site-profile'
import EmailContacts from './components/EmailContacts.jsx'

const root = createRoot(document.getElementById('root'))
const review = import.meta.env.EDITOR_REHEARSAL

function render(props) {
  root.render(<StrictMode><App {...props} /></StrictMode>)
}

async function openSite() {
  try {
    const page = review
      ? await (await import('./rehearsal')).rehearsalPage()
      : { profile: await loadProfile(window.kaitlynProfile) }
    render(page)
  } catch {
    root.render(<Preview.Provider value={review}><main className="site-fallback">
      <h1>Kaitlyn Edejer</h1><p>We couldn’t load the site just now.</p>
      <button className="button" onClick={() => location.reload()}>Try again</button>
      <ExternalLink href={links.studio}>Book at The Mat in Vallejo ↗</ExternalLink>
      <ExternalLink href={links.pinkRoom}>Book at The Pink Room in Vacaville ↗</ExternalLink>
      <EmailContacts />
    </main></Preview.Provider>)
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
