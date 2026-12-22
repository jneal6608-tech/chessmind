import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const BUILD_ID = Date.now().toString(36);

/** version.json (for the update check) and the service worker with the list of files to keep offline. */
function selfUpdate(): Plugin {
  return {
    name: 'chessmind-self-update',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID, built: new Date().toISOString() }) });
      const sw = `// ChessMind service worker (generated at build ${BUILD_ID}).
const VERSION = ${JSON.stringify(BUILD_ID)};
const PRECACHE = ${JSON.stringify(['./', './index.html', './favicon.svg', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', ...files.map((f) => './' + f), './engine/stockfish-19-lite-single.js', './engine/stockfish-19-lite-single.wasm'])};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open('cm-' + VERSION).then((c) => Promise.all(PRECACHE.map((u) => c.add(u).catch(() => undefined)))));
});
self.addEventListener('activate', (e) => {
  // Keep older hashed files (a page still open may need them); drop caches older than the last two builds.
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('cm-')).slice(0, -2).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const isPage = e.request.mode === 'navigate' || url.pathname.endsWith('/index.html');
  const isVersion = url.pathname.endsWith('/version.json');
  if (isVersion) return;
  if (isPage) {
    // Network first, so a new version arrives as soon as you are online.
    e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open('cm-' + VERSION).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreVary: true }).then((r) => r || caches.match('./index.html', { ignoreVary: true }))));
    return;
  }
  // Hashed assets and the engine never change: cache first.
  e.respondWith(caches.match(e.request, { ignoreVary: true }).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open('cm-' + VERSION).then((c) => c.put(e.request, copy)); } return r; })));
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}

// base './' makes the build work from any sub-path (Netlify, Vercel, GitHub Pages, a USB stick).
export default defineConfig({
  base: './',
  define: { __BUILD_ID__: JSON.stringify(process.env.NODE_ENV === 'production' || process.argv.includes('build') ? BUILD_ID : 'dev') },
  plugins: [react(), tailwindcss(), selfUpdate()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { environment: 'node', testTimeout: 120000, hookTimeout: 120000 },
} as never);
