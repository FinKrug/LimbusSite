import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The scraper writes its JSON to ../data; the app imports it from there via "@data".
const dataDir = fileURLToPath(new URL('../data', import.meta.url))

export default defineConfig({
  plugins: [react()],
  // When this copy was built: sent with feedback so a report can be matched to the code (t15).
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString().slice(0, 16) + 'Z') },
  // Absolute asset paths: gift pages live at /gifts/<id>/, so a relative ./assets/ would point into
  // that folder (2026-12-04). The site is served from the domain's root (gesellschaftmd.com); the
  // one-file copy inlines everything, so it doesn't care.
  base: '/',
  resolve: { alias: { '@data': dataDir } },
  server: { fs: { allow: ['..'] } },
  // The bundled gift data makes one ~1 MB chunk (~170 kB gzipped); that's fine.
  build: { chunkSizeWarningLimit: 1500 },
  test: { environment: 'node' },
})
