// The puzzle library: about 40,000 puzzles from the Lichess database (CC0),
// split into one small file per rating band (public/puzzles/), loaded when
// needed and then kept for offline use by the service worker.
import { Chess } from 'chess.js';
import type { Exercise } from './types';
import { BANK } from './bank';
import { exercises } from '../store/db';
import { tryMove } from '../chess/util';
import { lineResult } from '../coach/teach';
import { THEME_LABEL } from './themes';
import { BAND_MAX, BAND_MIN, BAND_STEP, CODE_TAG, themeOfTags, themesOfTags } from './libraryThemes';

/** A puzzle before it is opened: enough to choose from thousands without working out positions. */
export interface LibRow {
  id: string; rating: number; theme: string; themes: string[];
  /** Position before the opponent's move, then all moves (theirs first). */
  fen: string; moves: string[]; phase?: Exercise['phase'];
  /** Bundled puzzles carry the finished exercise. */
  ex?: Exercise;
}
export const isLibraryId = (id: string) => id.startsWith('li-');

export function parseRows(text: string): LibRow[] {
  return text.split('\n').filter(Boolean).map((l) => {
    const [id, fen, moves, rating, codes] = l.split('|');
    const tags = [...(codes ?? '')].map((c) => CODE_TAG[c]).filter(Boolean);
    return { id: 'li-' + id, fen: fen + ' 0 1', moves: moves.split(' '), rating: Number(rating), theme: themeOfTags(tags), themes: themesOfTags(tags),
      phase: tags.includes('endgame') ? 'endgame' : tags.includes('opening') ? 'opening' : 'middlegame' };
  });
}

export function decodePuzzle(r: LibRow): Exercise {
  if (r.ex) return r.ex;
  const c = new Chess(r.fen);
  tryMove(c, r.moves[0]);
  const fen = c.fen(), solution = r.moves.slice(1);
  let result = '';
  try { result = lineResult(fen, solution); } catch { /* the name of the idea is enough */ }
  return {
    id: r.id, source: 'bank', kind: 'tactic', theme: r.theme, fen, solution, rating: r.rating, phase: r.phase ?? 'middlegame',
    prompt: 'Your opponent just moved. Find the best move.', explanation: result || `the idea is: ${THEME_LABEL[r.theme] ?? r.theme}`, goal: 'best', prevFen: new Chess(r.fen).fen(), lastMove: r.moves[0],
  };
}

const bundled = (): LibRow[] => BANK.filter((e) => e.source === 'bank' && e.goal === 'best' && e.solution.length % 2 === 1)
  .map((e) => ({ id: e.id, rating: e.rating, theme: e.theme, themes: [e.theme], fen: e.fen, moves: e.solution, phase: e.phase, ex: e }));

const cache = new Map<string, Promise<LibRow[]>>();
/** Tests start from an empty cache. */
export function resetLibrary() { cache.clear(); }
function file(name: string): Promise<LibRow[]> {
  let p = cache.get(name);
  if (!p) {
    p = fetch(`./puzzles/${name}.txt`).then((r) => { if (!r.ok) throw new Error(`puzzles ${r.status}`); return r.text(); }).then(parseRows);
    p.catch(() => cache.delete(name)); // offline now: try again next time
    cache.set(name, p);
  }
  return p;
}
export const bandOf = (rating: number) => Math.max(BAND_MIN, Math.min(BAND_MAX, Math.floor(rating / BAND_STEP) * BAND_STEP));
export const loadBand = (rating: number) => file(String(bandOf(rating)));

/** Library puzzles within `width` of a rating; the bundled ones when the library can't be reached. */
export async function loadNear(rating: number, width = 100): Promise<LibRow[]> {
  const names = new Set<number>();
  for (let r = rating - width; r <= rating + width; r += BAND_STEP) names.add(bandOf(r));
  names.add(bandOf(rating + width));
  const got = await Promise.all([...names].map((b) => file(String(b)).catch(() => [] as LibRow[])));
  const rows = got.flat();
  return rows.length ? rows : bundled();
}
export const loadOpeningPuzzles = (courseId: string) => file(`opening-${courseId}`);

/** Themes that decide most games come up more often than rare ones. */
const COMMON = new Set(['fork', 'pin', 'mate_in_1', 'mate_in_2', 'capture_hanging', 'advantage', 'discovered', 'defense', 'skewer', 'deflection', 'king_attack', 'back_rank', 'eg_rook', 'eg_pawn']);
export function chooseNext(pool: LibRow[], o: { rating: number; seen: Set<string>; weak: string[]; rand: () => number }): LibRow | null {
  const fresh = pool.filter((p) => !o.seen.has(p.id));
  for (const w of [75, 150, 300, 600, 5000]) {
    const near = fresh.filter((p) => Math.abs(p.rating - o.rating) <= w);
    if (!near.length) continue;
    const weak = near.filter((p) => p.themes.some((t) => o.weak.includes(t)));
    const common = near.filter((p) => COMMON.has(p.theme));
    const src = weak.length && o.rand() < 0.45 ? weak : common.length && o.rand() < 0.6 ? common : near;
    return src[Math.floor(o.rand() * src.length)];
  }
  return null;
}
/** A set of puzzles on given themes, easiest first. */
export function chooseSet(pool: LibRow[], o: { themes?: string[]; count: number; lo: number; hi: number; seen: Set<string>; rand: () => number }): LibRow[] {
  const fits = pool.filter((p) => !o.seen.has(p.id) && (!o.themes?.length || p.themes.some((t) => o.themes!.includes(t))));
  const mid = (o.lo + o.hi) / 2, half = (o.hi - o.lo) / 2;
  const out = fits.filter((p) => Math.abs(p.rating - mid) <= half).map((p) => ({ p, k: o.rand() })).sort((a, b) => a.k - b.k).slice(0, o.count).map((x) => x.p);
  if (out.length < o.count) for (const p of fits.sort((a, b) => Math.abs(a.rating - mid) - Math.abs(b.rating - mid))) { if (out.length >= o.count) break; if (!out.includes(p)) out.push(p); }
  return out.sort((a, b) => a.rating - b.rating);
}
/** Load and choose a set in one go. */
export async function puzzleSet(o: { themes?: string[]; count: number; rating: number; width?: number; seen?: Set<string>; rand?: () => number }): Promise<Exercise[]> {
  const w = o.width ?? 150;
  const pool = await loadNear(o.rating, w);
  return chooseSet(pool, { themes: o.themes, count: o.count, lo: o.rating - w, hi: o.rating + w, seen: o.seen ?? new Set(), rand: o.rand ?? Math.random }).map(decodePuzzle);
}

/** Keep a library puzzle in the app's own database, so reviews find it after a reload and offline. */
export async function rememberPuzzle(e: Exercise): Promise<void> {
  if (isLibraryId(e.id)) await exercises.put(e);
}
