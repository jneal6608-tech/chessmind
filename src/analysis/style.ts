// Your playing style, from your games: how you play (habits) and what you
// are good at (results by kind of position), plus the classic player type you
// are closest to (Style Mirror).
import { Chess } from 'chess.js';
import type { GameRecord } from './types';
import type { SkillReport } from './skills';
import { tryMove, START_FEN } from '../chess/util';

export interface StyleAxis { key: string; label: string; left: string; right: string; value: number; note: string }
export interface Archetype { id: string; name: string; tagline: string; vector: Record<string, number>; study: string[] }
export interface StyleProfile {
  games: number;
  axes: StyleAxis[];
  /** Habits as plain facts. */
  facts: string[];
  firstMoves: { white: Record<string, number>; vsE4: Record<string, number>; vsD4: Record<string, number>; vsOther: Record<string, number> };
  /** Positive: you do better in sharp positions than quiet ones (rating points). */
  sharpEdge: number | null;
  endgameEdge: number | null;
  mirror: { archetype: Archetype; match: number; runnerUp: Archetype; summary: string } | null;
}

export const ARCHETYPES: Archetype[] = [
  { id: 'tal', name: 'The Attacker (Tal)', tagline: 'Initiative, sacrifices and complications around the king.', vector: { aggression: 85, openness: 75, risk: 85, theory: 55 },
    study: ['Sacrifices on f7/f2 and h7/h2', 'Attacking with opposite-side castling', 'Keeping the initiative when material is down'] },
  { id: 'kasparov', name: 'The Dynamic Player (Kasparov)', tagline: 'Deep preparation, energy and activity for every piece.', vector: { aggression: 75, openness: 65, risk: 60, theory: 85 },
    study: ['Dynamic pawn structures (Sicilian, King\'s Indian)', 'Piece activity over material', 'Opening preparation'] },
  { id: 'capablanca', name: 'The Technician (Capablanca)', tagline: 'Simple, clear moves and flawless endgames.', vector: { aggression: 40, openness: 50, risk: 25, theory: 35 },
    study: ['Rook endgames', 'Trading into winning endgames', 'Simplifying when ahead'] },
  { id: 'petrosian', name: 'The Defender (Petrosian)', tagline: 'Prophylaxis first: nothing happens on the board without permission.', vector: { aggression: 25, openness: 30, risk: 15, theory: 45 },
    study: ['Prophylactic moves ("what does my opponent want?")', 'Exchange sacrifices for control', 'Closed positions'] },
  { id: 'carlsen', name: 'The Grinder (Carlsen)', tagline: 'Small edges squeezed for hours; universal openings.', vector: { aggression: 50, openness: 50, risk: 35, theory: 40 },
    study: ['Converting small advantages', 'Playing on in equal endgames', 'Flexible opening set-ups'] },
  { id: 'fischer', name: 'The Classicist (Fischer)', tagline: 'Open lines, active bishops and principled main lines.', vector: { aggression: 65, openness: 70, risk: 45, theory: 75 },
    study: ['Open Sicilians and the Ruy Lopez', 'Bishop vs knight', 'Clear, forcing plans'] },
];

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

interface Ply { san: string; color: 'w' | 'b'; piece: string; from: string; captured?: string; promotion?: string }
const board = (fen: string) => fen.slice(0, fen.indexOf(' '));
const count = (b: string, ch: string) => { let n = 0; for (const x of b) if (x === ch) n++; return n; };
/** The moves of a game with piece, capture and promotion. Analysed games are read from their
 *  stored positions (fast); others are replayed with chess.js. */
function plies(g: GameRecord): Ply[] {
  const a = g.analysis;
  if (a && a.moves.length === g.moves.length) {
    return a.moves.map((m) => {
      const san = m.san, color = m.color as 'w' | 'b';
      const piece = san.startsWith('O-O') ? 'k' : /^[KQRBN]/.test(san) ? san[0].toLowerCase() : 'p';
      let captured: string | undefined;
      if (san.includes('x')) {
        const b0 = board(m.fenBefore), b1 = board(m.fenAfter);
        for (const t of 'pnbrq') { const ch = color === 'w' ? t : t.toUpperCase(); if (count(b1, ch) < count(b0, ch)) { captured = t; break; } }
        captured ??= 'p';
      }
      const promo = san.match(/=([QRBN])/)?.[1]?.toLowerCase();
      return { san, color, piece, from: m.uci.slice(0, 2), captured, promotion: promo };
    });
  }
  const c = new Chess();
  const out: Ply[] = [];
  for (const u of g.moves) { const mv = tryMove(c, u); if (!mv) break; out.push({ san: mv.san, color: mv.color, piece: mv.piece, from: mv.from, captured: mv.captured, promotion: mv.promotion }); }
  return out;
}

export function buildStyle(gamesIn: GameRecord[], skills?: SkillReport): StyleProfile {
  const games = gamesIn.filter((g) => !g.startFen || g.startFen === START_FEN).slice(-80);
  let myMoves = 0, captures = 0, checks = 0, pawnStorm = 0, sacs = 0, earlyTrades = 0, castledEarly = 0, castledLong = 0, opposite = 0, queensOff = 0, bookPly = 0, bookN = 0, kingSafeGames = 0;
  const first = { white: {} as Record<string, number>, vsE4: {} as Record<string, number>, vsD4: {} as Record<string, number>, vsOther: {} as Record<string, number> };
  for (const g of games) {
    let myCastle: string | null = null, theirCastle: string | null = null, pawnTradesEarly = 0, castleBy = 99, qOffBy = 99;
    let queens = 2;
    plies(g).forEach((mv, i) => {
      const mine = mv.color === g.userColor;
      if (i === 0 && mine) first.white[mv.san] = (first.white[mv.san] ?? 0) + 1;
      if (i === 1 && mine) { const op = g.sans[0]; const bucket = op === 'e4' ? first.vsE4 : op === 'd4' ? first.vsD4 : first.vsOther; bucket[mv.san] = (bucket[mv.san] ?? 0) + 1; }
      if (mv.san.startsWith('O-O')) { if (mine) { myCastle = mv.san; castleBy = Math.floor(i / 2) + 1; } else theirCastle = mv.san; }
      if (i < 30 && mv.captured && (mv.piece === 'p' || mv.captured === 'p')) pawnTradesEarly++;
      // Count queens incrementally (scanning the board every move is slow).
      if (mv.captured === 'q') queens--;
      if (mv.promotion === 'q') queens++;
      if (qOffBy === 99 && queens === 0) qOffBy = Math.floor(i / 2) + 1;
      if (!mine) return;
      myMoves++;
      if (mv.captured) captures++;
      if (mv.san.includes('+')) checks++;
      // Pawn storm: g/h (or a/b) pawn pushes toward the enemy king after castling.
      if (mv.piece === 'p' && theirCastle && i > 14 && ((theirCastle === 'O-O' && 'gh'.includes(mv.from[0])) || (theirCastle === 'O-O-O' && 'ab'.includes(mv.from[0])))) pawnStorm++;
    });
    if (castleBy <= 10) castledEarly++;
    if (myCastle === 'O-O-O') castledLong++;
    if (myCastle && theirCastle && myCastle !== theirCastle) opposite++;
    if (qOffBy <= 20) queensOff++;
    if (pawnTradesEarly >= 2) earlyTrades++;
    if (myCastle) kingSafeGames++;
    if (g.opening) { bookPly += g.opening.ply; bookN++; }
    sacs += g.analysis?.moves.filter((m) => m.color === g.userColor && m.cls === 'brilliant').length ?? 0;
  }
  const n = games.length;
  const aggression = clamp(30 + pct(captures + checks * 1.5, myMoves) * 1.2 + pct(pawnStorm, Math.max(1, n)) * 0.6 + pct(opposite, Math.max(1, n)) * 0.3 + sacs * 4);
  const openness = clamp(25 + pct(earlyTrades, Math.max(1, n)) * 0.7 - pct(queensOff, Math.max(1, n)) * 0.1);
  const theory = clamp(bookN ? (bookPly / bookN - 4) * 7 : 40);
  const timeouts = games.filter((g) => /time/i.test(g.termination)).length;
  const risk = clamp(20 + pct(opposite, Math.max(1, n)) * 0.6 + sacs * 6 + pct(castledLong, Math.max(1, n)) * 0.4 + (100 - pct(castledEarly, Math.max(1, n))) * 0.25);
  const core = (k: string) => skills?.core.find((s) => s.key === k)?.rating ?? null;
  const sharp = [core('tactics'), core('calculation'), core('attack')].filter((x): x is number => x !== null);
  const quiet = [core('strategy'), core('endgame'), core('conversion')].filter((x): x is number => x !== null);
  const sharpEdge = sharp.length && quiet.length ? Math.round(sharp.reduce((a, b) => a + b, 0) / sharp.length - quiet.reduce((a, b) => a + b, 0) / quiet.length) : null;
  const endgameEdge = core('endgame') !== null && core('middlegame') !== null ? core('endgame')! - core('middlegame')! : null;
  const axes: StyleAxis[] = [
    { key: 'aggression', label: 'Attacking vs positional', left: 'Positional', right: 'Attacking', value: aggression, note: `${pct(captures, myMoves)}% of your moves are captures, ${pct(checks, myMoves)}% checks; pawn storms in ${pct(pawnStorm > 0 ? Math.min(pawnStorm, n) : 0, Math.max(1, n))}% of games.` },
    { key: 'openness', label: 'Closed vs open positions', left: 'Closed', right: 'Open', value: openness, note: `Pawns are traded early in ${pct(earlyTrades, Math.max(1, n))}% of your games; queens come off by move 20 in ${pct(queensOff, Math.max(1, n))}%.` },
    { key: 'risk', label: 'Safety vs risk', left: 'Safe', right: 'Risky', value: risk, note: `You castle by move 10 in ${pct(castledEarly, Math.max(1, n))}% of games; opposite-side castling in ${pct(opposite, Math.max(1, n))}%.` },
    { key: 'theory', label: 'Light vs heavy theory', left: 'Light', right: 'Theory', value: theory, note: bookN ? `Your games stay in known opening theory for ${(bookPly / bookN / 2).toFixed(1)} moves on average.` : 'Not enough opening data yet.' },
  ];
  const facts: string[] = [];
  if (n) {
    facts.push(`You castle by move 10 in ${pct(castledEarly, n)}% of games${castledLong ? `, queenside in ${pct(castledLong, n)}%` : ''}.`);
    if (sharpEdge !== null) facts.push(sharpEdge >= 40 ? `You play better in sharp positions than quiet ones (+${sharpEdge}).` : sharpEdge <= -40 ? `You play better in quiet positions than sharp ones (${-sharpEdge} points).` : 'You play sharp and quiet positions about equally well.');
    if (timeouts) facts.push(`${timeouts} of your last ${n} games ended on time.`);
    if (kingSafeGames < n * 0.7) facts.push(`You don't castle in ${pct(n - kingSafeGames, n)}% of games.`);
  }
  // Style Mirror: closest archetype by distance on the four axes.
  let mirror: StyleProfile['mirror'] = null;
  if (n >= 3) {
    const vec: Record<string, number> = { aggression, openness, risk, theory };
    const dist = (a: Archetype) => Math.sqrt(Object.keys(vec).reduce((s, k) => s + (vec[k] - a.vector[k]) ** 2, 0));
    const ranked = ARCHETYPES.map((a) => ({ a, d: dist(a) })).sort((x, y) => x.d - y.d);
    const match = Math.round(Math.max(0, 100 - ranked[0].d / 1.6));
    mirror = { archetype: ranked[0].a, runnerUp: ranked[1].a, match,
      summary: `Your games look most like ${ranked[0].a.name.split(' (')[0].toLowerCase()} play (${match}% match), with a touch of ${ranked[1].a.name.split(' (')[0].replace('The ', '').toLowerCase()}.` };
  }
  return { games: n, axes, facts, firstMoves: first, sharpEdge, endgameEdge, mirror };
}
