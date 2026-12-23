// The service worker, run for real in Node with small stand-ins for the
// browser's caches and network.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fillWorker } from '../src/sw/build';
import { offlineWords } from '../src/services/offline';

const O = 'https://x.test/app/';
type Net = (url: string) => Response | Promise<Response>;
class FakeCache {
  m = new Map<string, Response>();
  key = (r: Request | string) => new URL(typeof r === 'string' ? r : r.url, O).href;
  async match(r: Request | string) { return this.m.get(this.key(r))?.clone(); }
  async put(r: Request | string, v: Response) { this.m.set(this.key(r), v); }
}
function world() {
  const stores = new Map<string, FakeCache>();
  const caches = {
    open: async (n: string) => { if (!stores.has(n)) stores.set(n, new FakeCache()); return stores.get(n)!; },
    keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n),
    match: async (r: Request | string) => { for (const c of stores.values()) { const h = await c.match(r); if (h) return h; } return undefined; },
  };
  return { stores, caches };
}
function worker(w: ReturnType<typeof world>, net: { f: Net }, version = 'v1', lib = 'L1', core = ['./index.html', './a.js'], extra = ['./puzzles/1000.txt', './puzzles/1100.txt']) {
  const on: Record<string, (e: any) => void> = {};
  const self = { addEventListener: (k: string, f: any) => { on[k] = f; }, skipWaiting: () => undefined, clients: { claim: async () => undefined } };
  const code = fillWorker(readFileSync('src/sw/sw.js', 'utf8'), { version, lib, core, extra });
  const R = class extends Request { constructor(u: string | Request, i?: RequestInit) { super(typeof u === 'string' ? new URL(u, O).href : u, i); } };
  vm.runInNewContext(code, { self, caches: w.caches, location: new URL(O), URL, Request: R, Response, Promise, setTimeout: (f: () => void) => setTimeout(f, 20), clearTimeout, fetch: async (r: Request | string) => net.f(typeof r === 'string' ? new URL(r, O).href : r.url) });
  const run = async (k: string, e: object = {}) => { let p: Promise<unknown> = Promise.resolve(); on[k]({ ...e, waitUntil: (x: Promise<unknown>) => { p = x; } }); return p; };
  return {
    install: () => run('install'), activate: () => run('activate'),
    say: async (data: string) => { const got: any[] = []; await run('message', { data, source: { postMessage: (x: any) => got.push(x) } }); return got; },
    get: async (path: string, mode = 'cors') => { let r: Promise<Response> | undefined; on.fetch({ request: { url: new URL(path, O).href, method: 'GET', mode }, respondWith: (x: Promise<Response>) => { r = x; } }); return r && (await r).text(); },
  };
}
const ok: Net = (u) => new Response('net ' + new URL(u).pathname);
const dead: Net = () => { throw new TypeError('offline'); };

describe('offline', () => {
  it('after install and fill, everything opens without a connection, puzzles never opened before included', async () => {
    const net = { f: ok }, s = worker(world(), net);
    await s.install(); await s.activate();
    expect((await s.say('fill')).at(-1)).toEqual({ type: 'offline', have: 4, total: 4 });
    net.f = dead;
    expect(await s.get('./', 'navigate')).toBe('net /app/index.html');
    expect(await s.get('./a.js')).toBe('net /app/a.js');
    expect(await s.get('./puzzles/1100.txt')).toBe('net /app/puzzles/1100.txt');
  });
  it('an install that misses an app file fails, so the old version stays and the browser tries again', async () => {
    const s = worker(world(), { f: (u) => (u.endsWith('a.js') ? new Response('', { status: 503 }) : ok(u)) });
    await expect(s.install()).rejects.toThrow();
  });
  it('a broken puzzle download is counted as missing and picked up by the next fill', async () => {
    const net: { f: Net } = { f: (u) => (u.endsWith('1100.txt') ? dead(u) : ok(u)) }, s = worker(world(), net);
    await s.install();
    expect((await s.say('fill')).at(-1)).toMatchObject({ have: 3, total: 4 });
    expect(await s.say('status')).toEqual([{ type: 'offline', have: 3, total: 4 }]);
    net.f = ok;
    expect((await s.say('fill')).at(-1)).toMatchObject({ have: 4, total: 4 });
  });
  it('updates keep the puzzles without downloading them again', async () => {
    const w = world(), net = { f: ok };
    for (const v of ['v1', 'v2', 'v3', 'v4']) { const s = worker(w, net, v); await s.install(); await s.activate(); await s.say('fill'); if (v === 'v1') net.f = (u) => { if (u.includes('puzzles')) throw new Error('downloaded again'); return ok(u); }; }
    const s = worker(w, { f: dead }, 'v4');
    expect(await s.get('./puzzles/1000.txt')).toBe('net /app/puzzles/1000.txt');
    expect([...w.stores.keys()]).toEqual(['cmlib-L1', 'cm-v3', 'cm-v4']);
  });
  it('old puzzles go only once the new ones are all here', async () => {
    const w = world(), net = { f: ok };
    const a = worker(w, net); await a.install(); await a.say('fill');
    const b = worker(w, net, 'v2', 'L2'); await b.install(); await b.activate();
    net.f = dead; await b.say('fill');
    expect(w.stores.has('cmlib-L1')).toBe(true);
    net.f = ok; await b.say('fill');
    expect(w.stores.has('cmlib-L1')).toBe(false);
  });
  it('offline after an update, the page is the current version, not the oldest one kept', async () => {
    const w = world(), net = { f: (() => new Response('one')) as Net };
    await worker(w, net, 'v1').install();
    net.f = () => new Response('two');
    const s = worker(w, net, 'v2'); await s.install(); net.f = dead;
    expect(await s.get('./', 'navigate')).toBe('two');
  });
  it('a connection that hangs or a server error opens the saved page', async () => {
    const net = { f: ok }, s = worker(world(), net);
    await s.install();
    net.f = () => new Promise<Response>(() => undefined);
    expect(await s.get('./', 'navigate')).toBe('net /app/index.html');
    net.f = () => new Response('oops', { status: 500 });
    expect(await s.get('./', 'navigate')).toBe('net /app/index.html');
  });
  it('online, the newest page is served', async () => {
    const net: { f: Net } = { f: ok }, s = worker(world(), net);
    await s.install(); net.f = () => new Response('new');
    expect(await s.get('./', 'navigate')).toBe('new');
  });
});

describe('offline status in Settings', () => {
  it('says plainly whether the device is ready', () => {
    expect(offlineWords(null, true)).toMatch(/Checking/);
    expect(offlineWords({ have: 9, total: 9 }, true)).toMatch(/^Ready\./);
    expect(offlineWords({ have: 3, total: 9 }, true)).toBe('Saving for offline use: 3 of 9 files.');
    expect(offlineWords({ have: 3, total: 9 }, false)).toMatch(/Connect to the internet/);
  });
});
