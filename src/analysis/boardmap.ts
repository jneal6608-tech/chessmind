// Board Map: how well you play depending on WHERE the fight is. Every move of
// yours is tagged with the part of the board that mattered (the squares of
// your move, the engine's move, the threat and the tactic), then accuracy and
// errors are aggregated per wing, file, rank and square. A second pass looks
// at who had the initiative, so attack and defence are rated per wing too, and
// a third looks at key squares occupied by a piece ("their knight on e5").
import { Chess, type Square, type PieceSymbol, type Color } from 'chess.js';
import type { GameRecord, MoveAnalysis } from './types';
import { accuracyToElo, shrink } from './ratingModel';
import { gameAccuracy } from './review';
import { scoreFor } from './strength';
import { findKing, fileOf, rankOf, PIECE_NAME, FILES } from '../chess/util';
import { kingPressure } from '../coach/positional';

export type Wing = 'queenside' | 'centre' | 'kingside';
export const WINGS: Wing[] = ['queenside', 'centre', 'kingside'];
export const wingOf = (sq: string): Wing => { const f = fileOf(sq); return f <= 2 ? 'queenside' : f <= 4 ? 'centre' : 'kingside'; };
// d and e files are "centre"; c is queenside, f kingside.
const wingOfFile = (f: number): Wing => (f <= 2 ? 'queenside' : f <= 4 ? 'centre' : 'kingside');

export interface RegionStat {
  key: string;
  label: string;
  moves: number;
  games: number;
  accuracy: number | null;
  errors: number;
  /** Average winning chances lost per move (percentage points). */
  avgLoss: number;
  rating: number | null;
  /** Your error positions here (game id + ply), for drills. */
  errorPlies: { gameId: string; ply: number }[];
  /** Best evidence sentence. */
  note: string;
}
export interface PresenceStat { key: string; label: string; games: number; score: number; accuracy: number | null; rating: number | null; delta: number }
export interface BoardMap {
  overall: { accuracy: number | null; perf: number };
  wings: RegionStat[];
  files: RegionStat[];
  ranks: RegionStat[];
  squares: Record<string, RegionStat>;
  attack: Record<Wing | 'all', RegionStat>;
  defence: Record<Wing | 'all', RegionStat>;
  /** "When a knight is on e5 …" (key squares, either side). */
  presence: PresenceStat[];
  headlines: string[];
}

const sq = (u?: string) => (u && u.length >= 4 ? (u.slice(2, 4) as Square) : undefined);
const sqFrom = (u?: string) => (u && u.length >= 4 ? (u.slice(0, 2) as Square) : undefined);
const isErr = (m: MoveAnalysis) => m.cls === 'blunder' || m.cls === 'mistake' || m.cls === 'miss';

/** The squares that mattered for this move, with weights. */
export function keySquares(m: MoveAnalysis): Map<string, number> {
  const w = new Map<string, number>();
  const add = (s: string | undefined, v: number) => { if (s) w.set(s, Math.max(w.get(s) ?? 0, v)); };
  add(sq(m.bestUci), 1);
  add(sqFrom(m.bestUci), 0.4);
  add(sq(m.uci), m.uci === m.bestUci ? 1 : 0.6);
  add(sq(m.threatUci), 0.9);
  for (const x of m.motifsBest) for (const s of x.squares) add(s, 0.8);
  if (isErr(m)) add(sq(m.replyLineUci[0]), 0.8);
  return w;
}

/** Who is pressing: 'attack' when you have the initiative, 'defence' when they do. */
export function initiative(m: MoveAnalysis): { side: 'attack' | 'defence' | null; wing: Wing } {
  const me = m.color as Color, them: Color = me === 'w' ? 'b' : 'w';
  const c = new Chess(m.fenBefore);
  const sign = me === 'w' ? 1 : -1;
  const v = m.evalBefore * sign;
  const forcing = /[x+]/.test(m.bestSan ?? '');
  const theirK = findKing(c, them), myK = findKing(c, me);
  const pressOn = kingPressure(c, them), pressedBy = kingPressure(c, me);
  const bestTo = sq(m.bestUci);
  const nearTheirKing = bestTo ? Math.max(Math.abs(fileOf(bestTo) - fileOf(theirK)), Math.abs(rankOf(bestTo) - rankOf(theirK))) <= 2 : false;
  const replyTo = sq(m.replyLineUci[0]);
  const nearMyKing = replyTo ? Math.max(Math.abs(fileOf(replyTo) - fileOf(myK)), Math.abs(rankOf(replyTo) - rankOf(myK))) <= 2 : false;
  if (v >= 60 && (nearTheirKing || pressOn >= 3 || (forcing && m.motifsBest.length > 0)))
    return { side: 'attack', wing: nearTheirKing || pressOn >= 3 ? wingOf(theirK) : bestTo ? wingOf(bestTo) : 'centre' };
  if ((v <= -60 || m.threatUci) && (nearMyKing || pressedBy >= 3 || !!m.threatUci))
    return { side: 'defence', wing: nearMyKing || pressedBy >= 3 ? wingOf(myK) : sq(m.threatUci) ? wingOf(sq(m.threatUci)!) : 'centre' };
  return { side: null, wing: bestTo ? wingOf(bestTo) : 'centre' };
}

interface Acc { ms: MoveAnalysis[]; games: Set<string>; loss: number; errs: { gameId: string; ply: number }[]; worst?: { m: MoveAnalysis; gameId: string } }
const acc0 = (): Acc => ({ ms: [], games: new Set(), loss: 0, errs: [] });
function push(a: Acc, m: MoveAnalysis, gameId: string) {
  a.ms.push(m); a.games.add(gameId); a.loss += m.winLoss;
  if (isErr(m)) { a.errs.push({ gameId, ply: m.ply }); if (!a.worst || m.winLoss > a.worst.m.winLoss) a.worst = { m, gameId }; }
}
const moveName = (m: MoveAnalysis) => `${Math.floor(m.ply / 2) + 1}${m.color === 'w' ? '.' : '...'}${m.san}`;

function stat(key: string, label: string, a: Acc, overallPerf: number, anchor: number, n0 = 40): RegionStat {
  const accuracy = a.ms.length ? gameAccuracy(a.ms.map((m) => m.accuracy)) : null;
  const rating = accuracy === null || a.ms.length < 6 ? null
    : Math.round(shrink(anchor + Math.max(-400, Math.min(400, (accuracyToElo(accuracy) - overallPerf) * 0.6)), anchor, a.ms.length, n0));
  const w = a.worst;
  return { key, label, moves: a.ms.length, games: a.games.size, accuracy, errors: a.errs.length, avgLoss: a.ms.length ? a.loss / a.ms.length : 0, rating, errorPlies: a.errs,
    note: w ? `Worst: ${moveName(w.m)} (best was ${w.m.bestSan})${w.m.tags[0] ? `: ${w.m.tags[0].why}` : ''}` : a.ms.length ? 'No serious errors here.' : 'Not enough moves yet.' };
}

/** Key squares worth tracking for "a piece sits on X". */
const PRESENCE_SQUARES = ['d4', 'e4', 'd5', 'e5', 'c4', 'c5', 'f4', 'f5', 'd6', 'e6', 'd3', 'e3', 'f7', 'f2', 'b5', 'g5', 'g4'];
const PRESENCE_PIECES: PieceSymbol[] = ['n', 'b', 'q', 'r', 'p'];

export function buildBoardMap(gamesIn: GameRecord[], anchor: number): BoardMap {
  const games = gamesIn.filter((g) => g.analysis);
  const all = acc0();
  const wings: Record<string, Acc> = {}, files: Record<string, Acc> = {}, ranks: Record<string, Acc> = {}, squares: Record<string, Acc> = {};
  const att: Record<string, Acc> = {}, def: Record<string, Acc> = {};
  const presence: Record<string, { games: Set<string>; score: number; ms: MoveAnalysis[] }> = {};
  for (const g of games) {
    const seenHere = new Map<string, number>(); // presence key -> user moves with that piece there
    for (const m of g.analysis!.moves) {
      if (m.color !== g.userColor || m.cls === 'forced' || m.cls === 'book') continue;
      push(all, m, g.id);
      const ks = keySquares(m);
      // A move counts once per region, for the strongest square in it.
      const wingW = new Map<string, number>(), fileW = new Map<string, number>(), rankW = new Map<string, number>();
      for (const [s, wt] of ks) {
        if (wt < 0.6) continue;
        wingW.set(wingOf(s), Math.max(wingW.get(wingOf(s)) ?? 0, wt));
        fileW.set(s[0], Math.max(fileW.get(s[0]) ?? 0, wt));
        // Ranks from your side: "your 7th rank" means the same for White and Black.
        const rel = String(g.userColor === 'w' ? Number(s[1]) : 9 - Number(s[1]));
        rankW.set(rel, Math.max(rankW.get(rel) ?? 0, wt));
        push(squares[s] ??= acc0(), m, g.id);
      }
      for (const k of wingW.keys()) push(wings[k] ??= acc0(), m, g.id);
      for (const k of fileW.keys()) push(files[k] ??= acc0(), m, g.id);
      for (const k of rankW.keys()) push(ranks[k] ??= acc0(), m, g.id);
      const ini = initiative(m);
      if (ini.side === 'attack') { push(att[ini.wing] ??= acc0(), m, g.id); push(att.all ??= acc0(), m, g.id); }
      if (ini.side === 'defence') { push(def[ini.wing] ??= acc0(), m, g.id); push(def.all ??= acc0(), m, g.id); }
      // Pieces on key squares (yours and theirs).
      const c = new Chess(m.fenBefore);
      for (const s of PRESENCE_SQUARES) {
        const p = c.get(s as Square);
        if (!p || !PRESENCE_PIECES.includes(p.type)) continue;
        if (p.type === 'p' && !['d4', 'e4', 'd5', 'e5', 'c5', 'f5', 'f4', 'e6', 'd6'].includes(s)) continue;
        const key = `${p.color === g.userColor ? 'my' : 'their'}-${p.type}-${s}`;
        seenHere.set(key, (seenHere.get(key) ?? 0) + 1);
        (presence[key] ??= { games: new Set(), score: 0, ms: [] }).ms.push(m);
      }
    }
    for (const [key, n] of seenHere) if (n >= 3) { const p = presence[key]; if (!p.games.has(g.id)) { p.games.add(g.id); p.score += scoreFor(g) ?? 0.5; } }
  }
  const overallAcc = all.ms.length ? gameAccuracy(all.ms.map((m) => m.accuracy)) : null;
  const overallPerf = overallAcc === null ? anchor : accuracyToElo(overallAcc);
  // Each group (sides, files, ranks, squares, attack/defence) is compared with its own
  // move-weighted average: a mistake touches more squares than a good move does, so
  // comparing a region with your overall accuracy would make every region look weak.
  const base = (accs: Acc[]) => {
    let w = 0, sum = 0;
    for (const a of accs) { if (a.ms.length < 3) continue; const acc = gameAccuracy(a.ms.map((m) => m.accuracy)); sum += accuracyToElo(acc) * a.ms.length; w += a.ms.length; }
    return w ? sum / w : overallPerf;
  };
  const totalScore = games.length ? games.reduce((s, g) => s + (scoreFor(g) ?? 0.5), 0) / games.length : 0.5;
  const WL: Record<Wing, string> = { queenside: 'Queenside (a-c files)', centre: 'Centre (d-e files)', kingside: 'Kingside (f-h files)' };
  const sideMap = (src: Record<string, Acc>, word: string) => Object.fromEntries((['all', ...WINGS] as const).map((w) => [w, stat(`${word}-${w}`, w === 'all' ? `${word === 'attack' ? 'Attacking' : 'Defending'} (all)` : `${word === 'attack' ? 'Attacking' : 'Defending'} ${w === 'centre' ? 'in the centre' : `on the ${w}`}`, src[w] ?? acc0(), sideBase, anchor, 30)])) as Record<Wing | 'all', RegionStat>;
  const sideBase = base([...WINGS.map((w) => att[w] ?? acc0()), ...WINGS.map((w) => def[w] ?? acc0())]);
  const presenceStats: PresenceStat[] = Object.entries(presence).filter(([, p]) => p.games.size >= 2).map(([key, p]) => {
    const [who, type, s] = key.split('-');
    const accuracy = p.ms.length ? gameAccuracy(p.ms.map((m) => m.accuracy)) : null;
    const score = p.score / p.games.size;
    const rating = accuracy === null ? null : Math.round(shrink(anchor + Math.max(-400, Math.min(400, (accuracyToElo(accuracy) - overallPerf) * 0.6)), anchor, p.ms.length, 30));
    return { key, label: `${who === 'my' ? 'Your' : 'Their'} ${PIECE_NAME[type as PieceSymbol]} on ${s}`, games: p.games.size, score, accuracy, rating, delta: score - totalScore };
  }).sort((a, b) => b.games - a.games);
  const wingBase = base(Object.values(wings)), fileBase = base(Object.values(files)), rankBase = base(Object.values(ranks)), sqBase = base(Object.values(squares));
  const wingStats = WINGS.map((w) => stat(w, WL[w], wings[w] ?? acc0(), wingBase, anchor));
  const fileStats = [...FILES].map((f) => stat(`file-${f}`, `${f}-file`, files[f] ?? acc0(), fileBase, anchor));
  const rankStats = ['1', '2', '3', '4', '5', '6', '7', '8'].map((r) => stat(`rank-${r}`, `Your ${r}${r === '1' ? 'st' : r === '2' ? 'nd' : r === '3' ? 'rd' : 'th'} rank`, ranks[r] ?? acc0(), rankBase, anchor));
  const sqStats = Object.fromEntries(Object.entries(squares).map(([s, a]) => [s, stat(`sq-${s}`, s, a, sqBase, anchor, 25)]));
  const attack = sideMap(att, 'attack'), defence = sideMap(def, 'defence');

  // Headlines: the biggest gaps, in words.
  const heads: { w: number; t: string }[] = [];
  const rated = (xs: RegionStat[]) => xs.filter((x) => x.rating !== null && x.moves >= 12);
  const rw = rated(wingStats);
  if (rw.length >= 2) {
    const lo = rw.reduce((a, b) => (a.rating! < b.rating! ? a : b)), hi = rw.reduce((a, b) => (a.rating! > b.rating! ? a : b));
    if (hi.rating! - lo.rating! >= 40) heads.push({ w: hi.rating! - lo.rating!, t: `Your weakest area is the ${lo.key}: about ${lo.rating} there vs ${hi.rating} on the ${hi.key}.` });
  }
  const rf = rated(fileStats).sort((a, b) => a.rating! - b.rating!);
  if (rf[0] && anchor - rf[0].rating! >= 40) heads.push({ w: anchor - rf[0].rating!, t: `The ${rf[0].label} costs you the most: ${rf[0].errors} serious error${rf[0].errors === 1 ? '' : 's'} where the fight was on it.` });
  if (attack.all.rating !== null && defence.all.rating !== null) {
    const d = attack.all.rating - defence.all.rating;
    if (Math.abs(d) >= 40) heads.push({ w: Math.abs(d), t: d > 0 ? `You attack better than you defend (${attack.all.rating} vs ${defence.all.rating}).` : `You defend better than you attack (${defence.all.rating} vs ${attack.all.rating}): you let the initiative go.` });
  }
  const bad = presenceStats.filter((p) => p.games >= 3 && p.delta <= -0.2).sort((a, b) => a.delta - b.delta)[0];
  if (bad) heads.push({ w: -bad.delta * 300, t: `When there's ${bad.label.replace(/^Your/, 'your').replace(/^Their/, 'their')}, you score ${Math.round(bad.score * 100)}% (normally ${Math.round(totalScore * 100)}%).` });
  return { overall: { accuracy: overallAcc, perf: overallPerf }, wings: wingStats, files: fileStats, ranks: rankStats, squares: sqStats, attack, defence, presence: presenceStats,
    headlines: heads.sort((a, b) => b.w - a.w).map((h) => h.t).slice(0, 4) };
}

/** Colour for a heatmap cell: rating relative to your overall level. */
export function heat(rating: number | null, anchor: number): string {
  if (rating === null) return 'transparent';
  const d = Math.max(-250, Math.min(250, rating - anchor)) / 250;
  return d >= 0 ? `rgba(79,179,154,${0.15 + d * 0.55})` : `rgba(224,90,79,${0.15 - d * 0.55})`;
}
export { wingOfFile };
