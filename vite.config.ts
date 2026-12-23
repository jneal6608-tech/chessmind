import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fillWorker } from './src/sw/build';

const BUILD_ID = Date.now().toString(36);

/** version.json (for the update check) and the service worker with the list of files to keep offline. */
function selfUpdate(): Plugin {
  return {
    name: 'chessmind-self-update',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID, built: new Date().toISOString() }) });
      const list = (dir: string) => readdirSync(`public/${dir}`).sort().map((f) => `./${dir}/${f}`);
      const puzzles = list('puzzles'), hash = createHash('sha256');
      for (const f of puzzles) hash.update(f).update(readFileSync(`public/${f}`));
      const sw = fillWorker(readFileSync('src/sw/sw.js', 'utf8'), {
        version: BUILD_ID, lib: hash.digest('hex').slice(0, 10), extra: puzzles,
        core: ['./index.html', './favicon.svg', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', ...files.filter((f) => f !== 'index.html').map((f) => './' + f), ...list('pieces'), './engine/stockfish-19-lite-single.js', './engine/stockfish-19-lite-single.wasm'],
      });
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
