// Chess language: algebraic notation <-> plain words. Used by the tap-to-
// translate moves in coach text and by the Chess Language trainer.
import { Chess } from 'chess.js';
import { tryMove } from './util';

const PIECE: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };

/** "Nxf7+" -> "knight takes on f7, check". Works without a position (from the SAN alone). */
export function sanToWords(sanIn: string): string {
  const san = sanIn.replace(/[!?]+$/, '');
  const suffix = san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : '';
  const s = san.replace(/[+#]$/, '');
  if (s === 'O-O') return `castles kingside${suffix}`;
  if (s === 'O-O-O') return `castles queenside${suffix}`;
  const m = s.match(/^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?$/);
  if (!m) return san;
  const [, p, fromFile, fromRank, cap, to, promo] = m;
  const from = (fromFile ?? '') + (fromRank ?? '');
  let out: string;
  if (p) out = `${PIECE[p]}${from ? ` from ${from.length === 1 ? `the ${from}-${/[a-h]/.test(from) ? 'file' : 'rank'}` : from}` : ''} ${cap ? 'takes on' : 'to'} ${to}`;
  else out = cap ? `pawn on the ${fromFile}-file takes on ${to}` : `pawn to ${to}`;
  if (promo) out += `, promotes to a ${PIECE[promo]}`;
  return out + suffix;
}

/** A line of SAN ("1.e4 c6 2.d4") in plain words, numbered by side. */
export function lineToWords(sans: string[], firstColor: 'w' | 'b' = 'w', firstMoveNo = 1): string[] {
  return sans.map((s, i) => {
    const color = (i % 2 === 0) === (firstColor === 'w') ? 'White' : 'Black';
    const no = firstMoveNo + Math.floor((i + (firstColor === 'b' ? 1 : 0)) / 2);
    return `${no}. ${color}: ${sanToWords(s)}`;
  });
}

/** Strip move numbers: "1.e4 c6 2. d4" -> ["e4","c6","d4"]. */
export function parseLine(text: string): string[] {
  return text.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).map((x) => x.trim()).filter(Boolean);
}

/** Format SAN moves with numbers: ["e4","c6"] -> "1.e4 c6". */
export function numbered(sans: string[], firstColor: 'w' | 'b' = 'w', firstMoveNo = 1): string {
  let n = firstMoveNo, out = '';
  sans.forEach((s, i) => {
    const white = (i % 2 === 0) === (firstColor === 'w');
    if (white) out += `${out ? ' ' : ''}${n}.${s}`;
    else out += i === 0 ? `${n}...${s}` : ` ${s}`;
    if (!white) n++;
  });
  return out;
}

/** Is the typed notation the same move as `uci` in `fen`? Accepts sloppy input ("nf3", "Nf3!", "0-0", "exd5", "e8Q"). */
export function sameMove(fen: string, typed: string, uci: string): boolean {
  const c = new Chess(fen);
  const t = typed.trim().replace(/0/g, 'O').replace(/[!?]+$/, '');
  const fix = t.length > 1 && /^[kqrbn][a-h1-8x]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t;
  for (const cand of [fix, fix.replace(/=?([qrbn])$/i, (_, p) => '=' + p.toUpperCase())]) {
    try {
      const m = c.move(cand);
      if (m) return m.lan === uci;
    } catch { /* not this form */ }
  }
  return false;
}

/** SAN of a uci move (or null if illegal). */
export function sanFor(fen: string, uci: string): string | null {
  const c = new Chess(fen);
  const m = tryMove(c, uci);
  return m ? m.san : null;
}

/** Words -> a short description the trainer can ask ("knight takes on f7 with check"). */
export const wordsPrompt = (san: string) => sanToWords(san).replace(', check', ' with check').replace(', checkmate', ', checkmate!');

/** Tokens in free text that are moves: piece moves, captures, castling, or numbered pawn moves. */
export const MOVE_TOKEN = /(\d+\.(?:\.\.)?\s?)?\b((?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|[a-h]x[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?|(?<=\d\.(?:\.\.)?\s?)[a-h][1-8](?:=[QRBN])?[+#]?)/g;
