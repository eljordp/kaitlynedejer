import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import classes from './api/classes.js'

function serveClasses(server) {
  server.middlewares.use('/api/classes', classes)
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'studio-schedule',
      configureServer: serveClasses,
      configurePreviewServer: serveClasses,
    },
  ],
})
