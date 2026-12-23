import { describe, it, expect } from 'vitest';
import { outcome } from '../src/coach/brief';
import { Chess } from 'chess.js';
const uci = (fen: string, sans: string) => { const c = new Chess(fen); return sans.split(' ').map((s) => c.move(s).lan); };
const o = (fen: string, sans: string) => outcome(fen, uci(fen, sans));
describe('counting a line does not stop while a piece is still about to fall', () => {
  it('a fork two moves later is counted', () => {
    const f = 'rkb2b1r/p1q5/P1p5/Qp2R1pp/8/7P/1PP2PP1/2BR2K1 w - - 4 25';
    expect(o(f, 'Rxb5+ cxb5 Qxb5+ Qb6 Qe5+ Qc7 Qxh8 Bc5').delta).toBeGreaterThan(0);
  });
  it('the capturing piece that is taken back after an in-between move is counted', () => {
    const f = '2b2rk1/3n1p1p/ppQ1pn2/8/P2qN3/2p5/2Bb1PPP/R1B2RK1 w - - 0 23';
    expect(o(f, 'Nxd2 Ne5 Qc7 cxd2 Bxd2 Nd5').delta).toBeLessThanOrEqual(1);
  });
  it('a quiet line that trades much later still ends early', () => {
    const f = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(o(f, 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6').text).toBe('wins nothing');
  });
});
