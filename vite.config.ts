import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

/** Only in builds: the dev server needs inline scripts for hot reload. */
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'"
const csp = {
  name: 'csp', apply: 'build' as const,
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' as const }],
}

export default defineConfig({
  base: './',
  plugins: [react(), csp],
  server: { port: 4340, strictPort: true, host: '127.0.0.1' },
  preview: { port: 4340, strictPort: true, host: '127.0.0.1' },
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900, rolldownOptions: { input: ['index.html', 'about.html'] } },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60000, maxWorkers: 2 },
})
