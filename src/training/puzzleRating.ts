// Puzzle rating (Glicko-1): moves a lot while uncertain, then settles, and
// shows +/- after each rated puzzle. Only first tries in rated mode count.
import type { Attempt } from '../store/db';

export interface Glicko { rating: number; rd: number; games: number; history: { date: number; rating: number }[]; best: number }
const Q = Math.log(10) / 400;
const g = (rd: number) => 1 / Math.sqrt(1 + (3 * Q * Q * rd * rd) / (Math.PI * Math.PI));
const E = (r: number, ro: number, rdo: number) => 1 / (1 + 10 ** ((-g(rdo) * (r - ro)) / 400));

/** One update against a puzzle of rating `pr` (puzzles have a fixed RD of 80). */
export function glickoStep(r: number, rd: number, pr: number, score: number, prd = 80): { rating: number; rd: number } {
  const e = E(r, pr, prd);
  const d2 = 1 / (Q * Q * g(prd) ** 2 * e * (1 - e));
  const newRd = Math.sqrt(1 / (1 / (rd * rd) + 1 / d2));
  const rating = r + Q * newRd * newRd * g(prd) * (score - e);
  return { rating, rd: Math.max(45, newRd) };
}
export const RATED_MODES = new Set(['rated', 'pressure']);
export function puzzleRating(attempts: Attempt[], start = 1200): Glicko {
  let r = start, rd = 350, best = start;
  const history: { date: number; rating: number }[] = [];
  const at = attempts.filter((a) => RATED_MODES.has(a.mode)).sort((a, b) => a.date - b.date);
  let last = at[0]?.date ?? 0;
  for (const a of at) {
    // Uncertainty grows again after a long break.
    rd = Math.min(350, Math.sqrt(rd * rd + ((a.date - last) / 86400000) * 30));
    last = a.date;
    const s = glickoStep(r, rd, a.rating, a.success && !a.hints ? 1 : 0);
    r = s.rating; rd = s.rd;
    best = Math.max(best, r);
    history.push({ date: a.date, rating: Math.round(r) });
  }
  return { rating: Math.round(r), rd: Math.round(rd), games: at.length, history, best: Math.round(best) };
}
/** What a puzzle would do to your rating (for the "+12 / -8" preview). */
export function stakes(r: Glicko, pr: number) {
  const win = glickoStep(r.rating, r.rd, pr, 1).rating - r.rating, loss = glickoStep(r.rating, r.rd, pr, 0).rating - r.rating;
  return { win: Math.round(win), loss: Math.round(loss) };
}
