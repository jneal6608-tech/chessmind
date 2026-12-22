// The fast move helpers must agree with chess.js' public ones, or every tactical claim the coach makes could be wrong.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { make, rawMoves, rawSquare, unmake } from '../src/chess/fast';
import { moveGain } from '../src/chess/tactics';
import { parseRows } from '../src/training/library';

const rows = [600, 1200, 1800, 2400].flatMap((b) => parseRows(readFileSync(`public/puzzles/${b}.txt`, 'utf8')).filter((_, i) => i % 60 === 0));
describe('fast moves', () => {
  it('list the same moves in the same order, and undo cleanly', () => {
    for (const r of rows) {
      const c = new Chess(r.fen), fen = c.fen();
      const pub = c.moves({ verbose: true }), raw = rawMoves(c);
      expect(raw.map((m) => [m.from, m.to, m.piece, m.captured, m.promotion])).toEqual(pub.map((m) => [rawSquare(m.from), rawSquare(m.to), m.piece, m.captured, m.promotion]));
      raw.forEach((m, i) => { make(c, m); expect(c.fen()).toBe(pub[i].after); unmake(c); expect(c.fen()).toBe(fen); });
    }
  });
  it('keep a busy position quick to explain', () => {
    const t = performance.now();
    moveGain('r2qk2r/1p2ppbp/3p2p1/p1Pnn3/6b1/1N1BBN2/PP3PPP/R2QK2R w KQkq - 0 2', 'd3b5');
    expect(performance.now() - t).toBeLessThan(600);
  });
});
