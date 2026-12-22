// The puzzle library: every shipped file is sound, choosing is personal, and nothing is lost offline or after a reload.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { Chess } from 'chess.js';
import { parseRows, decodePuzzle, loadBand, loadNear, chooseNext, rememberPuzzle, resetLibrary, type LibRow } from '../src/training/library';
import { pathLevel } from '../src/training/puzzlePath';
import { THEME_LABEL } from '../src/training/themes';
import { THEME_GUIDE } from '../src/data/themeGuides';
import { TAG_THEME, COURSE_TAGS } from '../src/training/libraryThemes';
import { COURSES } from '../src/data/repertoire';
import { recordAttempt } from '../src/training/record';
import { loadAll } from '../src/services/data';
import { srs } from '../src/store/db';

const files = readdirSync('public/puzzles').filter((f) => f.endsWith('.txt'));
const read = (f: string) => parseRows(readFileSync(`public/puzzles/${f}`, 'utf8'));
const serve = () => vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ ok: true, text: async () => readFileSync('public/' + String(u).replace('./', ''), 'utf8') })));
afterEach(() => { vi.unstubAllGlobals(); resetLibrary(); });

describe('shipped puzzle files', () => {
  it('hold more than 30,000 puzzles', () => {
    expect(new Set(files.flatMap((f) => read(f).map((r) => r.id))).size).toBeGreaterThan(30000);
  });
  it('are legal from start to finish (a sample of every file)', () => {
    for (const f of files) {
      const rows = read(f);
      for (let i = 0; i < rows.length; i += Math.ceil(rows.length / 25)) {
        const e = decodePuzzle(rows[i]);
        const before = new Chess(e.prevFen!);
        before.move({ from: e.lastMove!.slice(0, 2), to: e.lastMove!.slice(2, 4), promotion: e.lastMove![4] });
        expect(before.fen(), e.id).toBe(e.fen);
        const c = new Chess(e.fen);
        expect(e.solution.length % 2, e.id).toBe(1); // you move first and last
        for (const u of e.solution) expect(() => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }), e.id).not.toThrow();
        if (e.theme.startsWith('mate_') || e.theme === 'smothered') expect(c.isCheckmate(), e.id).toBe(true);
      }
    }
  });
  it('have an opening file for every opening course', () => {
    for (const c of COURSES) { expect(COURSE_TAGS[c.id], c.id).toBeDefined(); expect(files).toContain(`opening-${c.id}.txt`); }
  });
  it('use only themes the coach can name and explain', () => {
    for (const [, t] of TAG_THEME) { expect(THEME_LABEL[t], t).toBeTruthy(); expect(THEME_GUIDE[t], t).toBeTruthy(); }
  });
});

describe('choosing the next puzzle', () => {
  const row = (id: string, rating: number, theme: string): LibRow => ({ id, rating, theme, themes: [theme], fen: '', moves: [] });
  const pool = [...Array.from({ length: 200 }, (_, i) => row('a' + i, 1200 + (i % 80), 'fork')), ...Array.from({ length: 40 }, (_, i) => row('w' + i, 1210 + i, 'pin'))];
  const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  it('leans toward what you miss, without drilling only that', () => {
    const r = seeded(5); let weak = 0;
    for (let i = 0; i < 1000; i++) if (chooseNext(pool, { rating: 1240, seen: new Set(), weak: ['pin'], rand: r })!.theme === 'pin') weak++;
    expect(weak).toBeGreaterThan(400); expect(weak).toBeLessThan(750);
  });
  it('never repeats a puzzle, and says so when none are left', () => {
    const seen = new Set<string>(); const r = seeded(9);
    for (let i = 0; i < pool.length; i++) { const p = chooseNext(pool, { rating: 1240, seen, weak: [], rand: r })!; expect(seen.has(p.id)).toBe(false); seen.add(p.id); }
    expect(chooseNext(pool, { rating: 1240, seen, weak: [], rand: r })).toBeNull();
  });
  it('stays near your rating when it can', () => {
    const wide = [row('x', 800, 'fork'), row('y', 1250, 'fork'), row('z', 2000, 'fork')];
    expect(chooseNext(wide, { rating: 1240, seen: new Set(), weak: [], rand: () => 0.5 })!.id).toBe('y');
  });
});

describe('loading', () => {
  it('loads the band for a rating, and clamps very low and very high ratings', async () => {
    serve();
    expect((await loadBand(1234)).every((r) => r.rating >= 1200 && r.rating < 1300)).toBe(true);
    expect((await loadBand(100)).length).toBeGreaterThan(0);
    expect((await loadBand(3400)).length).toBeGreaterThan(0);
  });
  it('falls back to the bundled puzzles when offline, and tries again later', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    const off = await loadNear(1200);
    expect(off.length).toBeGreaterThan(20);
    expect(off.every((r) => !r.id.startsWith('li-'))).toBe(true);
    expect(decodePuzzle(off[0]).solution.length).toBeGreaterThan(0);
    serve();
    expect((await loadNear(1200)).some((r) => r.id.startsWith('li-'))).toBe(true);
  });
});

describe('puzzles you miss', () => {
  it('come back in reviews after a reload, separate from positions from your games', async () => {
    const e = decodePuzzle(read('1200.txt')[0]);
    await recordAttempt(e, { success: false, timeMs: 1000, hints: 0, mode: 'rated' });
    const d = await loadAll();
    expect(d.exercises.some((x) => x.id === e.id)).toBe(true);
    expect(d.ownExercises.some((x) => x.id === e.id)).toBe(false);
    expect(await srs.get(e.id)).toBeDefined();
    expect(d.attempts.some((a) => a.exerciseId === e.id && !a.success)).toBe(true);
  });
  it('solved ones are counted but not stored', async () => {
    const e = decodePuzzle(read('1200.txt')[1]);
    await recordAttempt(e, { success: true, timeMs: 1000, hints: 0, mode: 'rated' });
    expect((await loadAll()).exercises.some((x) => x.id === e.id)).toBe(false);
    expect(await srs.get(e.id)).toBeUndefined();
  });
  it('can be kept without an attempt', async () => {
    const e = decodePuzzle(read('1300.txt')[2]);
    await rememberPuzzle(e);
    expect((await loadAll()).exercises.some((x) => x.id === e.id)).toBe(true);
  });
});

describe('the level path', () => {
  it('starts at level 1 and moves up as you solve', () => {
    expect(pathLevel(0)).toMatchObject({ level: 1, into: 0 });
    let last = 1;
    for (let n = 0; n < 3000; n += 7) { const p = pathLevel(n); expect(p.level).toBeGreaterThanOrEqual(last); expect(p.into).toBeLessThan(p.need); expect(p.name).toBeTruthy(); last = p.level; }
    expect(last).toBeGreaterThan(20);
  });
});

describe('weak themes', () => {
  const at = (theme: string, success: boolean, i: number) => ({ id: theme + i, exerciseId: 'x' + i, date: i, success, timeMs: 1, theme, kind: 'tactic' as const, rating: 1200, hints: 0, mode: 'rated' });
  it('come from your games and from what you keep missing', async () => {
    const { weakThemes } = await import('../src/training/weakThemes');
    const skills = { anchor: { rating: 1200 }, motifs: [{ key: 'mt:fork', label: 'Forks', rating: 1050 }, { key: 'mt:pin', label: 'Pins', rating: 1300 }, { key: 'mt:mate', label: 'Mates', rating: null }] } as never;
    const w = weakThemes(skills, [0, 1, 2, 3, 4].map((i) => at('trapped', i === 0, i)));
    expect(w.map((x) => x.theme).sort()).toEqual(['fork', 'trapped']);
    expect(w.find((x) => x.theme === 'trapped')!.why).toBe('You missed 4 of your last 5.');
    expect(weakThemes(undefined, [])).toEqual([]);
  });
});
