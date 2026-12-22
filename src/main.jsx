import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const root = createRoot(document.getElementById('root'))

if (['/dashboard', '/dashboard/', '/dashboard.html'].includes(window.location.pathname)) {
  document.title = 'Dashboard | Kaitlyn Edejer'
  const Dashboard = lazy(() => import('./dashboard/Dashboard.jsx'))
  root.render(
    <StrictMode>
      <Suspense fallback={<p role="status">Opening your dashboard…</p>}>
        <Dashboard />
      </Suspense>
    </StrictMode>,
  )
} else {
  root.render(<StrictMode><App /></StrictMode>)
}
