// Stockfish 19 WebAssembly in Web Workers (single-threaded builds: work on any
// static host, iPhone and Chromebooks; no cross-origin isolation headers).
// The analysis engine can use the full-strength NNUE build when it has been
// deployed (see scripts/copy-engine.mjs) and chosen in Settings.
import { UciEngine, type Transport } from './uci';

export type Flavor = 'lite' | 'full';
let analysisFlavor: Flavor = 'lite';
/** Choose the analysis build before the engine first starts (or restart it after). */
export function setAnalysisFlavor(f: Flavor) {
  if (f === analysisFlavor) return;
  analysisFlavor = f;
  analysisEngine.terminate();
}
export async function fullEngineAvailable(): Promise<boolean> {
  // Used before and kept on this device: works offline too.
  try { if (await caches.match(`${import.meta.env.BASE_URL}engine/stockfish-19-single.js`) && await caches.match(`${import.meta.env.BASE_URL}engine/stockfish-19-single.wasm`)) return true; } catch { /* no cache storage */ }
  try { const r = await fetch(`${import.meta.env.BASE_URL}engine/stockfish-19-single.js`, { method: 'HEAD' }); return r.ok && !(r.headers.get('content-type') ?? '').includes('html'); } catch { return false; }
}

function workerTransport(flavor: () => Flavor): () => Transport {
  return () => {
    const file = flavor() === 'full' ? 'stockfish-19-single.js' : 'stockfish-19-lite-single.js';
    const w = new Worker(`${import.meta.env.BASE_URL}engine/${file}`);
    let cb: (l: string) => void = () => undefined;
    w.onmessage = (e) => {
      const d = typeof e.data === 'string' ? e.data : String(e.data ?? '');
      for (const line of d.split('\n')) if (line) cb(line.trim());
    };
    return { post: (c) => w.postMessage(c), onLine: (f) => { cb = f; }, terminate: () => w.terminate() };
  };
}

/** Independent engines, so nothing waits behind something else:
 *  play (opponent and endgame play-outs), analysis (background game reviews),
 *  coach (live lines, questions, exercise checking). Each starts on first use. */
export const playEngine = new UciEngine(workerTransport(() => 'lite'));
export const analysisEngine = new UciEngine(workerTransport(() => analysisFlavor));
export const coachEngine = new UciEngine(workerTransport(() => 'lite'));
export const allEngines = [playEngine, analysisEngine, coachEngine];
