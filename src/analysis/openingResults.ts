// How your openings really go: results per opening family and per course.
import { Chess } from 'chess.js';
import type { GameRecord } from './types';
import { COURSES, COURSE_BY_ID, type Course } from '../data/repertoire';
import { COURSE_MATCH } from './openingRecs';
import { openingFamily } from '../openings/identify';

const outcome = (g: GameRecord): 'w' | 'd' | 'l' | null => (g.result === '1/2-1/2' ? 'd' : g.result === '*' ? null : (g.result === '1-0') === (g.userColor === 'w') ? 'w' : 'l');

export interface CourseResults { games: number; w: number; d: number; l: number; /** 0..1 */ score: number; /** Newest first. */ list: GameRecord[] }
/** Your finished games in a course's opening, with the course's colour. Null when you have none. */
export function resultsFor(courseId: string, games: GameRecord[]): CourseResults | null {
  const c = COURSE_BY_ID.get(courseId), match = COURSE_MATCH[courseId];
  if (!c || !match) return null;
  const list = games.filter((g) => g.userColor === c.color && g.opening && match.test(g.opening.name) && outcome(g)).sort((a, b) => b.date - a.date);
  if (!list.length) return null;
  const n = (k: 'w' | 'd' | 'l') => list.filter((g) => outcome(g) === k).length;
  const w = n('w'), d = n('d'), l = n('l');
  return { games: list.length, w, d, l, score: (w + d / 2) / list.length, list };
}
/** Courses whose own position is not simply what all their lines share. */
const SHOW: Record<string, number> = { 'e5-black': 2, dutch: 2, 'acc-dragon': 8, dragon: 10, najdorf: 10, 'anti-sicilian': 3, alekhine: 2, trompowsky: 3, reti: 3 };
/** The moves that lead to the position a course is known by. */
export function courseMoves(c: Course): string[] {
  const all = c.lines.map((l) => l.san.split(/\s+/));
  let n = 0;
  while (all.every((x) => x[n] !== undefined && x[n] === all[0][n])) n++;
  n = Math.max(4, n);
  if (c.color === 'w' && n % 2 === 0) n++; // end on your own move
  return all[0].slice(0, SHOW[c.id] ?? n);
}
const FENS = new Map<string, string>();
export function courseFen(c: Course): string {
  let f = FENS.get(c.id);
  if (!f) { const ch = new Chess(); for (const s of courseMoves(c)) ch.move(s); f = ch.fen(); FENS.set(c.id, f); }
  return f;
}
/** Courses in the order they matter to you: the ones you play most, then the rest. */
export function coursesByUse(games: GameRecord[]): { c: Course; r: CourseResults | null }[] {
  return COURSES.map((c) => ({ c, r: resultsFor(c.id, games) })).sort((a, b) => (b.r?.games ?? 0) - (a.r?.games ?? 0));
}

export interface PerfRow { family: string; color: 'w' | 'b'; games: number; w: number; d: number; l: number; acc: number; errors: number; ids: string[] }
export function openingPerformance(d: { games: GameRecord[] }): PerfRow[] {
  const map = new Map<string, PerfRow & { analysed: number }>();
  for (const g of d.games) {
    const fam = g.opening ? openingFamily(g.opening.name) : 'Unidentified';
    const k = `${fam}|${g.userColor}`;
    const row = map.get(k) ?? { family: fam, color: g.userColor, games: 0, w: 0, d: 0, l: 0, acc: 0, errors: 0, ids: [], analysed: 0 };
    row.games++; row.ids.push(g.id);
    const o = outcome(g); if (o) row[o]++;
    const ph = g.analysis?.phases.opening;
    if (ph?.moves) { row.analysed++; row.acc += ph.accuracy; row.errors += ph.mistakes + ph.blunders; }
    map.set(k, row);
  }
  return [...map.values()].map(({ analysed, ...r }) => ({ ...r, acc: analysed ? r.acc / analysed : NaN, errors: analysed ? r.errors / analysed : NaN })).sort((a, b) => b.games - a.games);
}
