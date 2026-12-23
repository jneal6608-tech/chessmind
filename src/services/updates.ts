// Self-updating: the build writes version.json; the app checks it on start,
// every 30 minutes and when it comes back to the foreground. A new version is
// applied automatically the next time the app is opened from scratch, or right
// away with the "Update now" banner. The service worker (src/sw/sw.js) keeps
// the app working offline and is refreshed with every build.
import { startOffline } from './offline';
declare const __BUILD_ID__: string;
const current = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';
let ready = false;
const subs = new Set<(r: boolean) => void>();
export function subscribeUpdate(f: (r: boolean) => void) { subs.add(f); f(ready); return () => { subs.delete(f); }; }

async function check() {
  if (current === 'dev') return;
  try {
    const r = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { id } = (await r.json()) as { id: string };
    if (id && id !== current && !ready) { ready = true; subs.forEach((f) => f(true)); (await navigator.serviceWorker?.getRegistration())?.update(); }
  } catch { /* offline */ }
}
export function startUpdateChecks() {
  if ('serviceWorker' in navigator && current !== 'dev') { navigator.serviceWorker.register('./sw.js').catch(() => undefined); startOffline(); }
  void check();
  setInterval(check, 30 * 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check(); });
}
