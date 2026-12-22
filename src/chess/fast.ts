// Fast make/undo for the small searches in tactics.ts and util.ts. chess.js'
// public move list builds text notation and two FENs for every move; these
// internals give the same moves in the same order without that work.
// They are private, so package.json pins the exact chess.js version and
// tests/fast.test.ts checks they agree with the public ones.
import type { Chess, PieceSymbol, Square } from 'chess.js';

export interface RawMove { from: number; to: number; piece: PieceSymbol; captured?: PieceSymbol; promotion?: PieceSymbol }
interface Internals { _moves(): RawMove[]; _makeMove(m: RawMove): void; _undoMove(): unknown }
const inner = (c: Chess) => c as unknown as Internals;
export const rawMoves = (c: Chess): RawMove[] => inner(c)._moves();
export const make = (c: Chess, m: RawMove): void => { inner(c)._makeMove(m); };
export const unmake = (c: Chess): void => { inner(c)._undoMove(); };
/** chess.js numbers squares 0 (a8) to 119 (h1), 16 per rank. */
export const rawSquare = (s: Square): number => (8 - Number(s[1])) * 16 + s.charCodeAt(0) - 97;
