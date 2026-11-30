// Woodpecker cycles, merging a backup from another device, and the opening
// explorer client (with a recorded-format fake of the Lichess API).
import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { buildWoodSet, cycleStats, currentCycle, recordWood, nextItem, targetMs, MAX_CYCLES } from '../src/training/woodpecker';
import { BANK } from '../src/training/bank';
import { mergeKv, preferIncoming, resetDbHandle, wipeAll, games, importAll, exportAll, kv } from '../src/store/db';
import { setExplorerFetch, fetchMasters, fetchAtLevel, fetchMasterPgn, ratingBuckets, speedsFor, scoreFor, ExplorerError } from '../src/services/explorer';
import type { Attempt } from '../src/store/db';
import type { GameRecord } from '../src/analysis/types';

describe('woodpecker', () => {
  const missed: Attempt[] = BANK.slice(0, 5).map((e, i) => ({ id: 'a' + i, exerciseId: e.id, date: i, success: false, timeMs: 1, theme: e.theme, kind: e.kind, rating: e.rating, hints: 0, mode: 'rated' }));
  it('builds a set with your missed puzzles first, no duplicates', () => {
    const set = buildWoodSet(BANK, missed, 1300, 30, 42);
    expect(set.items).toHaveLength(30);
    expect(new Set(set.items).size).toBe(30);
    const tactic = BANK.slice(0, 5).filter((e) => e.goal === 'best' && e.solution.length && e.kind !== 'endgame').map((e) => e.id);
    for (const id of tactic) expect(set.items).toContain(id);
  });
  it('runs cycles: progress, finishing, halving target, max cycles', () => {
    let set = buildWoodSet(BANK, [], 1300, 4, 7);
    let c = currentCycle(set, 1000)!;
    expect(c.n).toBe(1);
    for (const id of set.items) { set = recordWood(set, c, id, { ok: true, ms: 10000 }, 2000); c = set.cycles[0]; }
    expect(cycleStats(set, set.cycles[0]).finished).toBe(true);
    expect(targetMs(set)).toBe(20000); // 4 x 10s = 40s -> half
    const c2 = currentCycle(set)!;
    expect(c2.n).toBe(2);
    expect(nextItem(set, c2)).toBe(set.items[0]);
    for (let n = 2; n <= MAX_CYCLES; n++) { let cc = currentCycle(set)!; for (const id of set.items) { set = recordWood(set, cc, id, { ok: true, ms: 1000 }); cc = set.cycles[set.cycles.length - 1]; } }
    expect(currentCycle(set)).toBeNull();
  });
});

describe('moving data between devices', () => {
  it('keeps this device\'s settings and visit; combines progress', () => {
    expect(mergeKv('visit', { a: 1 }, { a: 2 })).toBeUndefined();
    const s = mergeKv('settings', { boardTheme: 'green', chesscomUser: '', aliases: ['a'] }, { boardTheme: 'walnut', chesscomUser: 'hero', aliases: ['b'] }) as Record<string, unknown>;
    expect(s.boardTheme).toBe('green');
    expect(s.chesscomUser).toBe('hero');
    expect(s.aliases).toEqual(['a', 'b']);
    expect(mergeKv('rushBest', { rush5: 10, rush3: 4 }, { rush5: 7, rushS: 20 })).toEqual({ rush5: 10, rush3: 4, rushS: 20 });
    expect((mergeKv('sync', { username: 'x', newestEnd: 5 }, { username: 'x', newestEnd: 9 }) as { newestEnd: number }).newestEnd).toBe(9);
    expect(mergeKv('blindLevel', 2, 4)).toBe(4);
  });
  it('an analysed game is never replaced by an unanalysed copy', () => {
    const base = { id: 'g', moves: [] } as unknown as GameRecord;
    const analysed = { ...base, analysis: { version: 5, depth: 14 } } as unknown as GameRecord;
    expect(preferIncoming('games', analysed, base)).toBe(false);
    expect(preferIncoming('games', base, analysed)).toBe(true);
    expect(preferIncoming('games', analysed, { ...base, analysis: { version: 5, depth: 16 } })).toBe(true);
  });
  it('round trip: import merges games without losing analysis, tokens never exported', async () => {
    resetDbHandle(); await wipeAll();
    await kv.set('lichessToken', 'lip_secret');
    await games.put({ id: 'g1', date: 1, source: 'import', pgn: '', moves: ['e2e4'], sans: ['e4'], userColor: 'w', result: '1-0', termination: '', opponent: { kind: 'human', name: 'x' }, analysis: { version: 5, depth: 14 } } as unknown as GameRecord);
    const json = await exportAll();
    expect(json).not.toContain('lip_secret');
    const other = JSON.parse(json);
    other.games[0] = { ...other.games[0], analysis: undefined };
    other.games.push({ ...other.games[0], id: 'g2' });
    await importAll(JSON.stringify(other), 'merge');
    const all = await games.all();
    expect(all.find((g) => g.id === 'g1')?.analysis).toBeTruthy();
    expect(all.some((g) => g.id === 'g2')).toBe(true);
  });
});

describe('opening explorer', () => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const masters = { white: 500, draws: 300, black: 200, moves: [{ uci: 'e2e4', san: 'e4', white: 300, draws: 150, black: 100, averageRating: 2400 }, { uci: 'd2d4', san: 'd4', white: 200, draws: 150, black: 100 }], topGames: [{ id: 'abc', winner: 'white', white: { name: 'Carlsen', rating: 2850 }, black: { name: 'Caruana', rating: 2800 }, year: 2019 }], opening: null };
  it('parses masters and level stats; builds the right request', async () => {
    const urls: string[] = [];
    setExplorerFetch(async (u) => { urls.push(u); return { ok: true, status: 200, json: async () => masters, text: async () => '' }; });
    const m = await fetchMasters(START);
    expect(m.total).toBe(1000);
    expect(m.moves[0]).toMatchObject({ san: 'e4', total: 550 });
    expect(m.topGames[0].white.name).toBe('Carlsen');
    expect(scoreFor(m.moves[0], 'w')).toBeCloseTo((300 + 75) / 550, 5);
    await fetchAtLevel(START, 1650, 'rapid');
    expect(urls[1]).toContain('/lichess?');
    expect(urls[1]).toContain('speeds=rapid');
    expect(urls[1]).toContain('ratings=1600,1800');
    // Cached: no second request for the same position.
    await fetchMasters(START);
    expect(urls.filter((u) => u.includes('/masters')).length).toBe(1);
  });
  it('rating buckets and speeds', () => {
    expect(ratingBuckets(1450)).toEqual([1400, 1600]);
    expect(ratingBuckets(800)).toEqual([0, 1000]);
    expect(ratingBuckets(2600)).toEqual([2500]);
    expect(speedsFor('blitz')).toEqual(['blitz']);
    expect(speedsFor(undefined)).toEqual(['blitz', 'rapid']);
  });
  it('explains when a token is needed, and works offline from the cache', async () => {
    setExplorerFetch(async () => ({ ok: false, status: 401, json: async () => ({}), text: async () => '' }));
    await expect(fetchMasters('8/8/8/8/8/8/8/K6k w - - 0 1')).rejects.toBeInstanceOf(ExplorerError);
    setExplorerFetch(async () => ({ ok: true, status: 200, json: async () => masters, text: async () => '[Event "x"]\n\n1. e4 e5 *' }));
    await fetchMasters(START);
    expect(await fetchMasterPgn('abc')).toContain('1. e4');
    setExplorerFetch(async () => { throw new TypeError('offline'); });
    const cached = await fetchMasters(START);
    expect(cached.total).toBe(1000);
    expect(await fetchMasterPgn('abc')).toContain('1. e4');
  });
});
