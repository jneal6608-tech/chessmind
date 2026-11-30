// Mistake DNA: your own recurring habits, found from the exact circumstances
// of your mistakes (which piece, where your king was, what just happened, how
// fast you moved), not just the broad theme. Each habit gets a name.
import { Chess, type Square } from 'chess.js';
import type { GameRecord, MoveAnalysis } from './types';
import { parseUci, findKing, fileOf, rankOf, PIECE_NAME } from '../chess/util';
import { threatOn } from '../chess/tactics';

export interface Habit { id: string; name: string; text: string; fix: string; count: number; games: number; examples: { gameId: string; ply: number; san: string }[]; cost: number }

interface Def { id: string; name: string; fix: string; text: (n: number, g: number, extra?: string) => string; test: (x: Ctx) => string | boolean }
interface Ctx { m: MoveAnalysis; prev?: MoveAnalysis; prevMine?: MoveAnalysis; g: GameRecord; c: Chess; after: Chess; piece: string; clockLow: boolean }

const DEFS: Def[] = [
  { id: 'king_pawns', name: 'The pawn-storm reflex', fix: 'Before pushing a pawn in front of your own king, ask what squares it stops covering.',
    text: (n, g) => `${n} mistakes in ${g} games came from pushing a pawn in front of your own castled king.`,
    test: ({ m, c, piece }) => { if (piece !== 'p') return false; const k = findKing(c, m.color); const f = fileOf(m.uci.slice(0, 2)); return Math.abs(f - fileOf(k)) <= 1 && (rankOf(k) === 0 || rankOf(k) === 7) && (fileOf(k) >= 5 || fileOf(k) <= 2); } },
  { id: 'loose_piece', name: 'The loose piece', fix: 'After choosing a square, check: can it be taken, and is it defended enough?',
    text: (n, g, x) => `${n} times in ${g} games you moved a piece to a square where it could simply be won${x ? ` (most often your ${x})` : ''}.`,
    test: ({ m, after, piece }) => piece !== 'k' && piece !== 'p' && threatOn(after.fen(), m.uci.slice(2, 4) as Square, m.color === 'w' ? 'b' : 'w') > 0 ? PIECE_NAME[piece as 'n'] : false },
  { id: 'after_capture', name: 'Ignoring the capture', fix: 'When your opponent captures, first look at recapturing or what the capture threatens.',
    text: (n, g) => `${n} mistakes in ${g} games came right after your opponent captured something, and you played your own idea instead of dealing with it.`,
    test: ({ m, prev }) => !!prev && prev.san.includes('x') && m.uci.slice(2, 4) !== prev.uci.slice(2, 4) && !m.san.includes('x') },
  { id: 'after_check', name: 'Rattled by checks', fix: 'After a check, look for the reply that also improves your position, and check their follow-up.',
    text: (n, g) => `${n} mistakes in ${g} games came in answer to a check.`,
    test: ({ prev }) => !!prev && prev.san.includes('+') },
  { id: 'winning_relax', name: 'Relaxing when winning', fix: 'When you are winning, look for their checks and tricks first: what is their only hope?',
    text: (n, g) => `${n} times in ${g} games you were clearly winning and made a serious mistake.`,
    test: ({ m }) => m.evalBefore * (m.color === 'w' ? 1 : -1) >= 300 },
  { id: 'chain', name: 'One mistake becomes two', fix: 'After a mistake, stop and reset: take a minute, find the most stubborn move.',
    text: (n, g) => `${n} times in ${g} games one serious mistake was followed by another within two moves.`,
    test: ({ prevMine }) => !!prevMine && (prevMine.cls === 'blunder' || prevMine.cls === 'mistake' || prevMine.cls === 'miss') },
  { id: 'fast', name: 'The instant move', fix: 'When pieces are in contact (captures, checks, threats), spend at least 10 seconds.',
    text: (n, g) => `${n} serious mistakes in ${g} games were played in under 4 seconds.`,
    test: ({ m }) => m.timeMs !== undefined && m.timeMs < 4000 },
  { id: 'time_trouble', name: 'Clock panic', fix: 'Keep a time reserve: aim to have 30% of your time left at move 30.',
    text: (n, g) => `${n} mistakes in ${g} games happened with very little time left.`,
    test: ({ clockLow }) => clockLow },
  { id: 'early_queen', name: 'The early queen trip', fix: 'Develop the knights and bishops first; bring the queen out when it has a target.',
    text: (n, g) => `${n} times in ${g} games an early queen move (before move 12) was a mistake.`,
    test: ({ m, piece }) => piece === 'q' && m.ply < 24 },
  { id: 'retreat', name: 'The passive retreat', fix: 'Before retreating, look for a move that defends AND does something: a counter-threat.',
    text: (n, g) => `${n} mistakes in ${g} games were backward moves when a more active move was there.`,
    test: ({ m, piece }) => { if (piece === 'p' || piece === 'k') return false; const { from, to } = parseUci(m.uci); const d = (rankOf(to) - rankOf(from)) * (m.color === 'w' ? 1 : -1); return d < 0 && !m.bestSan.startsWith(m.san[0]) ; } },
  { id: 'king_walk', name: 'The wandering king', fix: 'With queens on, keep the king behind pawns; move it only when forced.',
    text: (n, g) => `${n} mistakes in ${g} games were king moves in the middlegame.`,
    test: ({ m, piece }) => piece === 'k' && m.phase === 'middlegame' && !m.san.startsWith('O-O') },
  { id: 'grab', name: 'The pawn grab', fix: 'Before taking a pawn, ask what your opponent gets: tempo, open lines, an attack?',
    text: (n, g) => `${n} times in ${g} games taking a pawn was a mistake.`,
    test: ({ m }) => m.san.includes('x') && new Chess(m.fenBefore).get(m.uci.slice(2, 4) as Square)?.type === 'p' },
];

export function findHabits(gamesIn: GameRecord[]): Habit[] {
  const acc = new Map<string, { n: number; games: Set<string>; ex: Habit['examples']; cost: number; extra: Record<string, number> }>();
  for (const g of gamesIn) {
    const a = g.analysis;
    if (!a) continue;
    const base = g.timeControl && /^\d+/.test(g.timeControl) ? Number(g.timeControl.split('+')[0]) * 1000 : 0;
    let lastMine: MoveAnalysis | undefined;
    for (const m of a.moves) {
      if (m.color !== g.userColor) continue;
      const bad = m.cls === 'blunder' || m.cls === 'mistake' || m.cls === 'miss';
      if (bad) {
        const c = new Chess(m.fenBefore), after = new Chess(m.fenAfter);
        const piece = c.get(m.uci.slice(0, 2) as Square)?.type ?? 'p';
        const clockBefore = m.ply >= 2 ? g.clocks?.[m.ply - 2] : undefined;
        const ctx: Ctx = { m, prev: a.moves[m.ply - 1], prevMine: lastMine && m.ply - lastMine.ply <= 4 ? lastMine : undefined, g, c, after, piece, clockLow: !!base && clockBefore !== undefined && clockBefore < Math.max(20000, base * 0.1) };
        for (const d of DEFS) {
          const r = d.test(ctx);
          if (!r) continue;
          const s = acc.get(d.id) ?? { n: 0, games: new Set(), ex: [], cost: 0, extra: {} };
          s.n++; s.games.add(g.id); s.cost += m.winLoss;
          if (typeof r === 'string') s.extra[r] = (s.extra[r] ?? 0) + 1;
          if (s.ex.length < 8) s.ex.push({ gameId: g.id, ply: m.ply, san: `${Math.floor(m.ply / 2) + 1}${m.color === 'w' ? '.' : '...'}${m.san}` });
          acc.set(d.id, s);
        }
      }
      lastMine = bad ? m : lastMine && m.ply - lastMine.ply > 4 ? undefined : lastMine;
    }
  }
  return DEFS.flatMap((d) => {
    const s = acc.get(d.id);
    if (!s || s.n < 2 || s.games.size < 2) return [];
    const top = Object.entries(s.extra).sort((x, y) => y[1] - x[1])[0]?.[0];
    return [{ id: d.id, name: d.name, text: d.text(s.n, s.games.size, top), fix: d.fix, count: s.n, games: s.games.size, examples: s.ex, cost: Math.round(s.cost) }];
  }).sort((a, b) => b.cost - a.cost);
}
