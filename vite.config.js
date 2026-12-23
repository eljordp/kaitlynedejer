import { env } from 'node:process'
import { profileTimeoutMs } from './src/site-profile.js'
import { isRehearsal } from './server/editor-mode.js'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import classes from './api/classes.js'
import manage from './api/manage.js'
import site from './api/site.js'
import uploads from './api/uploads.js'
import asset from './api/asset.js'
import processMedia from './api/process-media.js'
import inquiries from './api/inquiries.js'

function serveSite(server) {
  for (const [name, handler] of Object.entries({ classes, manage, site, inquiries, uploads, asset, 'process-media': processMedia })) {
    server.middlewares.use('/api/' + name, handler)
  }
  server.middlewares.use((req, res, next) => {
    if (/^\/dashboard(?:\/|\.html)?(?:\?|$)/.test(req.url)) {
      req.url = '/index.html'
      res.setHeader('X-Robots-Tag', 'noindex, nofollow')
    }
    next()
  })
}

// A rehearsal is an explicit build target. Neither the production bundle nor
// the API ever accepts a query parameter to bypass authentication.
const rehearsal = isRehearsal(env)
export default defineConfig({
  define: {
    'import.meta.env.EDITOR_REHEARSAL': JSON.stringify(rehearsal),
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'kaitlyn-site',
      // Start content alongside the bundle, without loading published media
      // or the public profile on the dashboard or inside a draft preview.
      transformIndexHtml() {
        if (rehearsal) return []
        return [{
          tag: 'script', injectTo: 'head-prepend',
          children: `if (location.pathname === '/' && window === window.top) {
            window.kaitlynProfile = fetch('/api/site', {
              credentials: 'omit', signal: AbortSignal.timeout(${profileTimeoutMs})
            }).catch(() => null)
          }`,
        }]
      },
      configureServer: serveSite,
      configurePreviewServer: serveSite,
    },
  ],
})
