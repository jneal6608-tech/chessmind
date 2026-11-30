// Copies Stockfish 19 (WebAssembly, single-threaded: no special hosting
// headers needed) from node_modules into public/engine.
//  - lite (2 MB, smaller NNUE net): always; used on phones and for play.
//  - full (99 MB, the full NNUE net): only when FULL_ENGINE=1, for deeper,
//    stronger game reviews on laptops/desktops. Some free hosts limit file
//    sizes, which is why it is opt-in.
import { copyFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'stockfish', 'bin');
const out = join(root, 'public', 'engine');
mkdirSync(out, { recursive: true });
const files = ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm'];
const full = ['stockfish-19-single.js', 'stockfish-19-single.wasm'];
if (process.env.FULL_ENGINE === '1') files.push(...full);
else for (const f of full) rmSync(join(out, f), { force: true });
for (const f of files) {
  if (!existsSync(join(src, f))) throw new Error(`Missing ${f}: run npm install`);
  copyFileSync(join(src, f), join(out, f));
}
copyFileSync(join(root, 'node_modules', 'stockfish', 'Copying.txt'), join(out, 'LICENSE-Stockfish-GPLv3.txt'));
console.log(`Stockfish 19 copied to public/engine (${process.env.FULL_ENGINE === '1' ? 'lite + full' : 'lite'})`);
