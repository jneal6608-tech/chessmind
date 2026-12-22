import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadAll } from '../src/services/data';
import { buildSession, inRegion } from '../src/training/session';
import { resetLibrary } from '../src/training/library';
const serve = () => vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ ok: true, text: async () => readFileSync('public/' + String(u).replace('./', ''), 'utf8') })));
afterEach(() => { vi.unstubAllGlobals(); resetLibrary(); });
describe('practice sessions', () => {
  it('fill rare themes from the library', async () => {
    serve();
    const l = await buildSession(await loadAll(), 'tactics', 'deflection');
    expect(l).toHaveLength(10);
    expect(new Set(l.map((e) => e.id)).size).toBe(10);
    expect(l.every((e) => e.theme === 'deflection')).toBe(true);
  });
  it('a board-map region gives puzzles decided on that part of the board', async () => {
    serve();
    const l = await buildSession(await loadAll(), 'region', 'file-c');
    expect(l.length).toBeGreaterThan(5);
    expect(l.every((e) => e.solution[0][2] === 'c')).toBe(true);
    expect(inRegion('rank-7', 'c7')).toBe(true); expect(inRegion('rank-7', 'c6')).toBe(false);
    expect(inRegion('defence-queenside', 'b4')).toBe(true);
  });
  it('still work offline', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect((await buildSession(await loadAll(), 'tactics', 'fork')).length).toBeGreaterThan(5);
  });
});
