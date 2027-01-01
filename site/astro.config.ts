import { defineConfig } from 'astro/config'

/**
 * The presentation of SYNTH-01. The studio is built by Vite at the root of `dist`; this page is built beside it and joined by
 * `scripts/join-site.ts`, so that one folder is published. Its files lie in `about/`, apart from those of the studio.
 *
 * Every address starts with this word while Astro builds. Joining turns it into a relative one: the same files then work at the root of a
 * server, under /synth-01/ and in the preview folder.
 */
export const HERE = '/__here__'

export default defineConfig({
  base: HERE,
  outDir: '../dist-site',
  // The model, the icon and the pictures for links belong to the studio's build. Only the server for working on the page needs them here.
  publicDir: process.argv.includes('dev') ? '../public' : './public',
  trailingSlash: 'ignore',
  devToolbar: { enabled: false },
  build: { format: 'file', assets: 'about', inlineStylesheets: 'never' },
  vite: { build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 } },
})
