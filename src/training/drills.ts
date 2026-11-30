// Drill generators for Vision, Calculation, Imagination and Chess Language.
// Positions come from the engine-verified puzzle bank and the opening
// courses, so every answer is known without running the engine.
import { Chess, type Square, type PieceSymbol } from 'chess.js';
import bankJson from '../data/puzzles.json';
import type { Exercise } from './types';
import { COURSES } from '../data/repertoire';
import { tryMove, PIECE_NAME, VAL, FILES, sqOf, onBoard, fileOf, rankOf } from '../chess/util';
import { moveGain, threatOn } from '../chess/tactics';
import { sanToWords } from '../chess/language';
import { lookupOpening } from '../openings/identify';

const BANK = bankJson as Exercise[];
export function rng(seed: number) { let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
export const pickOne = <T,>(xs: T[], r: () => number) => xs[Math.floor(r() * xs.length)];
export function shuffle<T>(xs: T[], r: () => number) { const a = xs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const ALL_SQUARES: Square[] = [...FILES].flatMap((f) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => (f + r) as Square));

// ---------------------------------------------------------------- Vision
export interface MemoryQ { kind: 'what' | 'where'; square?: Square; piece?: { type: PieceSymbol; color: 'w' | 'b' }; answer: string; choices: string[]; text: string }
export interface MemoryDrill { fen: string; showMs: number; questions: MemoryQ[]; rating: number }
/** Board memory: see a position for a few seconds, then answer questions about it. */
export function memoryDrill(level: number, seed: number): MemoryDrill {
  const r = rng(seed);
  const maxPieces = 6 + level * 3;
  const cands = BANK.filter((e) => new Chess(e.fen).board().flat().filter(Boolean).length <= maxPieces);
  const ex = pickOne(cands.length ? cands : BANK, r);
  const c = new Chess(ex.fen);
  const occ = ALL_SQUARES.map((s) => ({ s, p: c.get(s) })).filter((x) => x.p) as { s: Square; p: { type: PieceSymbol; color: 'w' | 'b' } }[];
  const name = (p: { type: PieceSymbol; color: 'w' | 'b' } | undefined) => (p ? `${p.color === 'w' ? 'White' : 'Black'} ${PIECE_NAME[p.type]}` : 'Empty');
  const qs: MemoryQ[] = [];
  const nonPawn = occ.filter((x) => x.p.type !== 'p' && x.p.type !== 'k');
  for (const x of shuffle(occ, r).slice(0, 2)) {
    const opts = new Set([name(x.p), 'Empty', ...shuffle(occ, r).slice(0, 4).map((o) => name(o.p))]);
    qs.push({ kind: 'what', square: x.s, answer: name(x.p), choices: shuffle([...opts].slice(0, 4).concat(opts.has(name(x.p)) ? [] : [name(x.p)]), r), text: `What was on ${x.s}?` });
  }
  const tgt = pickOne(nonPawn.length ? nonPawn : occ, r);
  qs.push({ kind: 'where', piece: tgt.p, answer: tgt.s, choices: [], text: `Tap the square of the ${name(tgt.p).toLowerCase()}${occ.filter((o) => o.p.type === tgt.p.type && o.p.color === tgt.p.color).length > 1 ? ' (any one)' : ''}.` });
  return { fen: ex.fen, showMs: Math.max(3000, 9000 - level * 1200), questions: qs, rating: 700 + level * 180 + occ.length * 15 };
}
/** All squares where `type`/`color` stands (for "where" answers with several pieces). */
export function squaresOf(fen: string, p: { type: PieceSymbol; color: 'w' | 'b' }) { const c = new Chess(fen); return ALL_SQUARES.filter((s) => { const x = c.get(s); return x && x.type === p.type && x.color === p.color; }); }

/** Loose pieces: attacked and not defended enough (either side). */
export function loosePieces(fen: string): Square[] {
  const c = new Chess(fen);
  return ALL_SQUARES.filter((s) => { const p = c.get(s); if (!p || p.type === 'k') return false; return threatOn(fen, s, p.color === 'w' ? 'b' : 'w') > 0; });
}
export function scanDrill(seed: number) {
  const r = rng(seed);
  for (let i = 0; i < 40; i++) {
    const ex = pickOne(BANK, r);
    const loose = loosePieces(ex.fen);
    if (loose.length >= 1 && loose.length <= 4) return { fen: ex.fen, answer: loose, rating: 900 + loose.length * 120 };
  }
  return { fen: BANK[0].fen, answer: loosePieces(BANK[0].fen), rating: 1000 };
}
/** Count every check (or capture) for the side to move. */
export function countDrill(seed: number, kind: 'checks' | 'captures') {
  const r = rng(seed);
  for (let i = 0; i < 40; i++) {
    const ex = pickOne(BANK, r);
    const c = new Chess(ex.fen);
    const ms = c.moves({ verbose: true }).filter((m) => (kind === 'checks' ? m.san.includes('+') || m.san.includes('#') : !!m.captured));
    if (ms.length >= 1 && ms.length <= 7) return { fen: ex.fen, answer: ms.map((m) => m.lan), sans: ms.map((m) => m.san), rating: 850 + ms.length * 110 };
  }
  return null;
}
/** Knight route: shortest path (squares) avoiding squares attacked by enemy pawns. */
export function knightRoute(seed: number) {
  const r = rng(seed);
  const blocked = new Set<string>();
  const nBlock = Math.floor(r() * 5);
  for (let i = 0; i < nBlock; i++) blocked.add(pickOne(ALL_SQUARES, r));
  for (;;) {
    const from = pickOne(ALL_SQUARES, r), to = pickOne(ALL_SQUARES, r);
    if (from === to || blocked.has(from) || blocked.has(to)) continue;
    const dist = knightDistance(from, to, blocked);
    if (dist >= 2 && dist <= 5) return { from, to, blocked: [...blocked] as Square[], moves: dist, rating: 700 + dist * 150 + blocked.size * 40 };
  }
}
export const knightSteps = (s: string) => [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].map(([df, dr]) => [fileOf(s) + df, rankOf(s) + dr]).filter(([f, rr]) => onBoard(f, rr)).map(([f, rr]) => sqOf(f, rr));
export function knightDistance(from: string, to: string, blocked = new Set<string>()): number {
  const seen = new Map([[from, 0]]);
  const q = [from];
  while (q.length) { const s = q.shift()!; if (s === to) return seen.get(s)!; for (const n of knightSteps(s)) if (!seen.has(n) && !blocked.has(n)) { seen.set(n, seen.get(s)! + 1); q.push(n); } }
  return 99;
}

// ---------------------------------------------------------------- Calculation
export interface VisualizeDrill { ex: Exercise; shown: string[]; showUci: string[]; fenEnd: string; answer: string; answerSan: string; rating: number; depth: number }
/** Visualise the line: the board stays at the start; the first moves are given in text; find the next one. */
export function visualizeDrill(depth: 1 | 2, seed: number): VisualizeDrill | null {
  const r = rng(seed);
  const need = depth * 2 + 1;
  const cands = BANK.filter((e) => e.solution.length >= need);
  if (!cands.length) return null;
  const ex = pickOne(cands, r);
  const c = new Chess(ex.fen);
  const shown: string[] = [];
  for (const u of ex.solution.slice(0, depth * 2)) { const m = tryMove(c, u); if (!m) return null; shown.push(m.san); }
  const ans = ex.solution[depth * 2];
  const fenEnd = c.fen();
  const m = tryMove(new Chess(fenEnd), ans);
  return { ex, shown, showUci: ex.solution.slice(0, depth * 2), fenEnd, answer: ans, answerSan: m?.san ?? ans, rating: ex.rating + depth * 150, depth };
}
/** Count it out: who wins the exchange on a square, and by how much? */
export function exchangeDrill(seed: number) {
  const r = rng(seed);
  for (let i = 0; i < 80; i++) {
    const ex = pickOne(BANK, r);
    const c = new Chess(ex.fen);
    const caps = c.moves({ verbose: true }).filter((m) => m.captured && c.attackers(m.to as Square, c.turn() === 'w' ? 'b' : 'w').length >= 1);
    if (!caps.length) continue;
    const m = pickOne(caps, r);
    const g = moveGain(ex.fen, m.lan);
    if (Math.abs(g) > 9) continue;
    return { fen: ex.fen, uci: m.lan, san: m.san, gain: g, rating: 950 + c.attackers(m.to as Square, c.turn()).length * 100 };
  }
  return null;
}
export const gainWords = (g: number) => (g === 0 ? 'Even trade' : g > 0 ? `Wins ${g === 1 ? 'a pawn' : g + ' points'}` : `Loses ${-g === 1 ? 'a pawn' : -g + ' points'}`);

// ---------------------------------------------------------------- Imagination
export type ImaginationKind = 'quiet' | 'sacrifice' | 'retreat' | 'underpromotion';
/** Puzzles whose answer is a move people don't look at: a quiet move, a sacrifice, a retreat, an underpromotion. */
let hunt: { ex: Exercise; kind: ImaginationKind }[] | null = null;
export function brilliantHunt(): { ex: Exercise; kind: ImaginationKind }[] {
  if (hunt) return hunt;
  hunt = [];
  for (const ex of BANK) {
    const u = ex.solution[0];
    if (!u) continue;
    const c = new Chess(ex.fen);
    const mv = tryMove(c, u);
    if (!mv) continue;
    let kind: ImaginationKind | null = null;
    if (mv.promotion && mv.promotion !== 'q') kind = 'underpromotion';
    else if (!mv.captured && !mv.san.includes('+') && ex.solution.length >= 3) kind = 'quiet';
    else if (mv.piece !== 'p' && mv.piece !== 'k' && threatOn(c.fen(), mv.to, mv.color === 'w' ? 'b' : 'w') >= 2 && ex.rating >= 900) kind = 'sacrifice';
    else if (mv.piece !== 'p' && (rankOf(mv.to) - rankOf(mv.from)) * (mv.color === 'w' ? 1 : -1) < 0 && !mv.captured) kind = 'retreat';
    if (kind) hunt.push({ ex, kind });
  }
  return hunt;
}
export const HUNT_TEXT: Record<ImaginationKind, string> = {
  quiet: 'The winning move is a quiet one: no check, no capture.',
  sacrifice: 'The winning move puts a piece where it can be taken.',
  retreat: 'The winning move goes backwards.',
  underpromotion: 'Promote, but not to a queen.',
};
/** Positions with a real enemy threat, for "What do they want?" */
export const threatPuzzles = () => BANK.filter((e) => e.theme === 'defense' || e.theme === 'mating_threat');
/** Targets: what the solution wins, named before you look. */
export function targetOf(ex: Exercise): string | null {
  const t = ex.explanation;
  const m = t.match(/(?:wins?|takes?|forks?|attacks?) (?:the |both )?(?:undefended )?(queen|rook|bishop|knight|pawn)(?: on ([a-h][1-8]))?/i);
  if (/mate/i.test(t) || ex.theme.startsWith('mate')) return 'Checkmate the king.';
  if (m) return `Win the ${m[1].toLowerCase()}${m[2] ? ` on ${m[2]}` : ''}.`;
  return null;
}

// ---------------------------------------------------------------- Chess language
export interface CourseLineRef { course: string; name: string; sans: string[]; color: 'w' | 'b' }
let lines: CourseLineRef[] | null = null;
export function openingLines(): CourseLineRef[] {
  lines ??= COURSES.flatMap((c) => c.lines.map((l) => ({ course: c.name, name: `${c.name}: ${l.name}`, sans: l.san.split(/\s+/), color: c.color })));
  return lines;
}
/** Read & play: a line in text, played on the board. */
export function readLine(len: number, seed: number) {
  const r = rng(seed);
  const l = pickOne(openingLines().filter((x) => x.sans.length >= len), r) ?? openingLines()[0];
  return { line: l, sans: l.sans.slice(0, len), rating: 600 + len * 110 };
}
/** Name that move: a random legal move in a real position; type it in notation. */
export function nameThatMove(seed: number) {
  const r = rng(seed);
  const ex = pickOne(BANK, r);
  const c = new Chess(ex.fen);
  const ms = c.moves({ verbose: true });
  // Favour the interesting notation: captures, checks, castling, promotions, ambiguous moves.
  const fancy = ms.filter((m) => m.captured || /[+#=]|O-O/.test(m.san) || /^[NR][a-h1-8]x?[a-h][1-8]/.test(m.san));
  const m = pickOne(fancy.length && r() < 0.7 ? fancy : ms, r);
  return { fen: ex.fen, uci: m.lan, san: m.san, words: sanToWords(m.san), rating: 600 + (m.san.length - 2) * 120 + (/^[NRBQ][a-h1-8]x?[a-h][1-8]/.test(m.san) ? 250 : 0) };
}
/** Picture it: read a short line, then answer what stands on a square. */
export function pictureIt(len: number, seed: number) {
  const r = rng(seed);
  const { line, sans } = readLine(len, seed);
  const c = new Chess();
  let last: { to: string; piece: PieceSymbol; color: 'w' | 'b' } | null = null;
  for (const s of sans) { const m = c.move(s); last = { to: m.to, piece: m.piece, color: m.color }; }
  const occupied = ALL_SQUARES.filter((s) => c.get(s));
  const q = r() < 0.6 && last ? last.to as Square : pickOne(occupied.filter((s) => !['1', '2', '7', '8'].includes(s[1])).concat(last ? [last.to as Square] : []), r);
  const p = c.get(q);
  const name = (x?: { type: PieceSymbol; color: 'w' | 'b' }) => (x ? `${x.color === 'w' ? 'White' : 'Black'} ${PIECE_NAME[x.type]}` : 'Empty');
  const choices = shuffle([...new Set([name(p), 'Empty', 'White pawn', 'Black pawn', 'White knight', 'Black knight', 'White bishop', 'Black bishop'])].slice(0, 5), r);
  if (!choices.includes(name(p))) choices[0] = name(p);
  return { line, sans, square: q, answer: name(p), choices: shuffle(choices, r), fen: c.fen(), rating: 700 + len * 120 };
}
/** Opening family name a course line reaches (Lichess names), and after how many moves. */
let named: { line: CourseLineRef; family: string; full: string; upto: number }[] | null = null;
function namedLines() {
  named ??= openingLines().flatMap((l) => {
    const c = new Chess();
    let full: string | null = null, upto = 0;
    for (let i = 0; i < Math.min(10, l.sans.length); i++) { try { c.move(l.sans[i]); } catch { break; } const o = lookupOpening(c.fen()); if (o) { full = o.name; upto = i + 1; } }
    return full ? [{ line: l, family: (full as string).split(':')[0], full: full as string, upto }] : [];
  });
  return named;
}
/** Name the opening from its moves. */
export function nameTheOpening(seed: number) {
  const r = rng(seed);
  const all = namedLines();
  const x = pickOne(all, r);
  const fams = [...new Set(all.map((y) => y.family))].filter((f) => f !== x.family);
  const choices = shuffle([x.family, ...shuffle(fams, r).slice(0, 3)], r);
  return { sans: x.line.sans.slice(0, x.upto), answer: x.family, full: x.full, choices, rating: 650 + x.upto * 60 };
}
export { VAL };
