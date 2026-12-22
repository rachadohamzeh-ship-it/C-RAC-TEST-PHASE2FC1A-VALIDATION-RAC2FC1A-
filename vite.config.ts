import { createHash } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

/** Emits a service worker that caches every built file, so the app opens offline. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = ['./', ...Object.keys(bundle).filter(f => f !== 'index.html'), ...readdirSync('public')]
      const hash = createHash('sha256')
      for (const f of Object.values(bundle)) hash.update(f.type === 'chunk' ? f.code : f.source)
      const version = hash.digest('hex').slice(0, 10)
      this.emitFile({
        type: 'asset', fileName: 'sw.js', source: `const CACHE = 'satr-${version}'
const FILES = ${JSON.stringify(files)}
// 'reload': the browser may still hold the page of the version before, which asks for files that are gone
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('satr-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith(caches.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreVary: true }).then(r => r || fetch(e.request)))
})
` })
    },
  }
}

/** One self-contained HTML file, for previews. */
const stripLinks: Plugin = {
  name: 'strip-links',
  transformIndexHtml: { order: 'pre', handler: html => html.replace(/<link rel="(manifest|icon|apple-touch-icon)".*\n/g, '') },
}

export default defineConfig(({ mode }) => mode === 'single'
  ? { base: './', publicDir: false, plugins: [stripLinks, viteSingleFile()], build: { outDir: 'dist-single' } }
  : { base: './', plugins: [offline()] })
