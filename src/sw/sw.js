// ChessMind service worker (template: src/sw/build.ts fills in the four values below).
// CORE: this version of the app, saved whole when it installs.
// LIB: the puzzles (and the big engine, if used). Kept across app updates.
const VERSION = __VERSION__, LIB_ID = __LIB__;
const CORE_FILES = __CORE_FILES__, LIB_FILES = __LIB_FILES__;
const CORE = 'cm-' + VERSION, LIB = 'cmlib-' + LIB_ID;

async function save(cacheName, url) {
  const r = await fetch(new Request(url, { cache: 'no-cache' })); // never save a stale copy from the browser's own cache
  if (!r.ok) throw new Error(url + ' ' + r.status);
  await (await caches.open(cacheName)).put(url, r);
}
const missing = async (cacheName, files) => {
  const c = await caches.open(cacheName), hits = await Promise.all(files.map((f) => c.match(f)));
  return files.filter((_, i) => !hits[i]);
};
async function status() {
  const gone = (await missing(CORE, CORE_FILES)).length + (await missing(LIB, LIB_FILES)).length;
  const total = CORE_FILES.length + LIB_FILES.length;
  return { type: 'offline', have: total - gone, total };
}
let filling = null;
async function fill(tell) {
  const todo = [...(await missing(CORE, CORE_FILES)).map((f) => [CORE, f]), ...(await missing(LIB, LIB_FILES)).map((f) => [LIB, f])];
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(todo.slice(i, i + 6).map(([c, f]) => save(c, f).catch(() => undefined)));
    tell(await status());
  }
  // The old puzzles go only once the new ones are all here.
  if (!(await missing(LIB, LIB_FILES)).length) for (const k of await caches.keys()) if (k.startsWith('cmlib-') && k !== LIB) await caches.delete(k);
}

// All of the app or nothing: if a file fails, the old version stays and the browser tries again later.
self.addEventListener('install', (e) => { e.waitUntil(Promise.all(CORE_FILES.map((f) => save(CORE, f).catch(() => save(CORE, f))))); });
self.addEventListener('activate', (e) => {
  // Keep the version before this one too (a page still open may need its files).
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('cm-') && k !== CORE).slice(0, -1).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => {
  const tell = (s) => { if (e.source) e.source.postMessage(s); };
  if (e.data === 'skip') self.skipWaiting();
  if (e.data === 'status') e.waitUntil(status().then(tell));
  if (e.data === 'fill') e.waitUntil((filling = filling || fill(tell).finally(() => { filling = null; })).then(status).then(tell));
});

async function saved(key) {
  for (const name of [CORE, LIB]) { const hit = await (await caches.open(name)).match(key, { ignoreVary: true }); if (hit) return hit; }
  return caches.match(key, { ignoreVary: true });
}
// The newest page when the connection answers in time, the saved one otherwise.
async function page(request) {
  const net = fetch(request).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r; });
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('slow')), 4000); });
  try { return await Promise.race([net, late]); }
  catch { return (await saved('./index.html')) || net; }
  finally { clearTimeout(timer); }
}
async function asset(request) {
  const hit = await saved(request);
  if (hit) return hit;
  const r = await fetch(request);
  if (r.ok && r.status === 200) {
    const copy = r.clone(), name = /\/(puzzles|engine)\//.test(new URL(request.url).pathname) ? LIB : CORE;
    caches.open(name).then((c) => c.put(request, copy)).catch(() => undefined);
  }
  return r;
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/version.json')) return;
  e.respondWith(e.request.mode === 'navigate' || url.pathname.endsWith('/index.html') ? page(e.request) : asset(e.request));
});
