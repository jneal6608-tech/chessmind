// Is everything saved on this device? The service worker (src/sw/sw.js) keeps
// the app itself; this asks it to fetch the puzzles too, and to say how far it is.
export interface OfflineState { have: number; total: number }
let state: OfflineState | null = null;
const subs = new Set<(s: OfflineState | null) => void>();
export function subscribeOffline(f: (s: OfflineState | null) => void) { subs.add(f); f(state); return () => { subs.delete(f); }; }

async function ask(what: 'fill' | 'status') {
  const reg = await navigator.serviceWorker?.getRegistration();
  (reg?.waiting ?? reg?.active)?.postMessage(what); // a new version that waits its turn can already get its files
}
/** Save whatever is still missing (does nothing when all of it is here). */
export const saveForOffline = () => { void ask(navigator.onLine ? 'fill' : 'status').catch(() => undefined); };

export function startOffline() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  sw.addEventListener('message', (e) => {
    if (e.data?.type !== 'offline') return;
    state = { have: e.data.have, total: e.data.total };
    subs.forEach((f) => f(state));
  });
  sw.startMessages();
  addEventListener('online', saveForOffline);
  sw.addEventListener('controllerchange', saveForOffline);
  void sw.ready.then((reg) => {
    setTimeout(saveForOffline, 3000); // the first screen comes first
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') saveForOffline(); }); });
  });
}

export function offlineWords(s: OfflineState | null, online: boolean): string {
  if (!s) return 'Checking what is saved on this device.';
  if (s.have >= s.total) return 'Ready. The whole app, the engine and every puzzle are saved on this device.';
  return online ? `Saving for offline use: ${s.have} of ${s.total} files.` : `${s.have} of ${s.total} files are saved. Connect to the internet once to get the rest.`;
}
