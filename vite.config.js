import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import classes from './api/classes.js'
import manage from './api/manage.js'
import site from './api/site.js'
import inquiries from './api/inquiries.js'

function serveSite(server) {
  for (const [name, handler] of Object.entries({ classes, manage, site, inquiries })) {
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

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'kaitlyn-site',
      configureServer: serveSite,
      configurePreviewServer: serveSite,
    },
  ],
})
