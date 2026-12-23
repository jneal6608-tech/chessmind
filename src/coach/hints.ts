// Hints that teach instead of pointing. Three levels, each giving away a bit
// more: (1) the IDEA, with the targets marked: "their rook on d7 has no
// defender", "your knight can hit two things at once"; (2) WHICH of your pieces
// does it and why; (3) the move itself as an arrow, with the reason.
import { Chess, type Square } from 'chess.js';
import { PIECE_NAME, tryMove, findKing, opp } from '../chess/util';
import { detectMotifs, type Motif } from '../chess/motifs';
import { ideaShort } from './brief';

export interface Hint { text: string; highlights: Record<string, 'hl-info' | 'hl-bad' | 'hl-good'>; arrow?: { from: string; to: string } }

const ORDER = ['back_rank_mate', 'mate', 'fork', 'skewer', 'pin', 'discovered', 'promotion', 'capture_hanging', 'winning_capture'];
const piece = (c: Chess, sq: string) => { const p = c.get(sq as Square); return p ? `${PIECE_NAME[p.type]} on ${sq}` : sq; };
const times = (n: number) => (n === 0 ? 'zero times' : n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const mark = (sqs: string[], tone: 'hl-info' | 'hl-bad' = 'hl-info') => Object.fromEntries(sqs.map((s) => [s, tone]));

/** Hints for finding `uci` in `fen` (side to move = you). */
export function buildHints(fen: string, uci: string): Hint[] {
  const c = new Chess(fen);
  const after = new Chess(fen);
  const mv = tryMove(after, uci);
  if (!mv) return [];
  const me = c.turn(), them = opp(me);
  const motifs = detectMotifs(fen, uci).filter((m) => m.kind !== 'check');
  const main: Motif | undefined = ORDER.map((k) => motifs.find((m) => m.kind === k)).find(Boolean);
  const moving = `${PIECE_NAME[mv.piece]} on ${mv.from}`;
  const legal = c.moves({ verbose: true });
  const checks = legal.filter((m) => m.san.includes('+') || m.san.includes('#')).length;
  const quiet = !mv.captured && !mv.san.includes('+') && !mv.san.includes('#');

  // ---- level 1: the idea, targets marked
  let idea: Hint;
  if (after.isCheckmate() || main?.kind === 'mate' || main?.kind === 'back_rank_mate') {
    const k = findKing(c, them);
    idea = { text: main?.kind === 'back_rank_mate' ? 'There is a checkmate. Their king is boxed in by its own pawns.' : `There is a checkmate. ${checks === 1 ? 'You have one check.' : 'Try each check.'} Where can the king go?`, highlights: mark([k], 'hl-bad') };
  } else if (main?.kind === 'fork') {
    const t = main.squares.slice(1);
    idea = { text: 'Two of their pieces can be hit at once. Which square attacks both?', highlights: mark(t, 'hl-bad') };
  } else if (main?.kind === 'pin' || main?.kind === 'skewer') {
    const [a, b] = main.squares.slice(1);
    idea = { text: main.kind === 'pin'
      ? `Their ${PIECE_NAME[c.get(a as Square)!.type]} is stuck in front of their ${PIECE_NAME[c.get(b as Square)!.type]}. Attack along that line.`
      : `Their ${PIECE_NAME[c.get(a as Square)!.type]} and ${PIECE_NAME[c.get(b as Square)!.type]} are on one line. Attack the front one.`, highlights: mark([a, b], 'hl-bad') };
  } else if (main?.kind === 'discovered') {
    const [unmasked, , target] = main.squares;
    idea = { text: `One of your own pieces is blocking your ${PIECE_NAME[c.get(unmasked as Square)?.type ?? 'q']}. Can it move with a threat?`, highlights: mark([unmasked, target]) };
  } else if (main?.kind === 'capture_hanging') {
    idea = { text: `Nothing defends their ${piece(c, mv.to)}. Can you take it safely?`, highlights: mark([mv.to], 'hl-bad') };
  } else if (main?.kind === 'winning_capture') {
    const att = c.attackers(mv.to as Square, me).length, def = c.attackers(mv.to as Square, them).length;
    idea = { text: att > def ? `Count on ${mv.to}: you attack it ${times(att)}, they defend it ${times(def)}.` : `Look at their ${piece(c, mv.to)}. It is worth more than the piece that takes it.`, highlights: mark([mv.to], 'hl-bad') };
  } else if (main?.kind === 'promotion') {
    idea = { text: 'You have a pawn close to queening. What is stopping it?', highlights: mark([mv.from]) };
  } else if (quiet) {
    idea = { text: `Checks and captures don't work here. Look for a quiet move.`, highlights: {} };
  } else {
    idea = { text: `${mv.captured ? 'One of your captures works.' : 'One of your checks works.'} What is their best answer to each?`, highlights: {} };
  }

  // ---- level 2: which piece (the square stays hidden)
  const pieceHint: Hint = { text: `Move your ${moving}.`, highlights: { ...idea.highlights, [mv.from]: 'hl-good' } };

  // ---- level 3: the move
  const moveHint: Hint = { text: `Play ${mv.san}. ${ideaShort(fen, uci, true)}`, highlights: {}, arrow: { from: mv.from, to: mv.to } };
  return [idea, pieceHint, moveHint];
}
