import { describe, it, expect, afterAll } from 'vitest';
import { judge, whyBetter, judgeTry } from '../src/coach/better';
import { nodeEngine } from '../src/engine/node';
import { sanOf } from '../src/chess/util';

const e = nodeEngine();
afterAll(() => e.terminate());
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const cand = (fen: string, cp: number, pv: string[]) => ({ uci: pv[0], san: sanOf(fen, pv[0]), cp, pv });

describe('how good is a try', () => {
  it('best: no real difference', () => { expect(judge(40, 40)).toBe('best'); expect(judge(40, 32)).toBe('best'); });
  it('a move that scores higher than the stored best is best too', () => expect(judge(40, 90)).toBe('best'));
  it('good: sound, but there is better', () => { expect(judge(100, 40)).toBe('good'); });
  it('good: still winning, but a mate was there', () => expect(judge(9998, 700)).toBe('good'));
  it('two different mates are both fine', () => expect(judge(9998, 9994)).toBe('best'));
  it('winning a rook is good when a queen could be won', () => expect(judge(1500, 900)).toBe('good'));
  it('bad: throws the game away', () => { expect(judge(300, -200)).toBe('bad'); expect(judge(0, -9998)).toBe('bad'); expect(judge(9998, 0)).toBe('bad'); });
});

describe('why the other move is better', () => {
  it('names the order when your move belongs later in the line', () => {
    // Ladder: the check has to come first. 1.Qd8+ Rxd8 2.Rxd8# ; playing Rd7 first gives them a move.
    const fen = '1r4k1/5ppp/8/8/3Q4/8/5PPP/3R2K1 w - - 0 1';
    const best = cand(fen, 9996, ['d4d8', 'b8d8', 'd1d8']), mine = cand(fen, 100, ['d1d2', 'h7h6']);
    expect(whyBetter(fen, best, mine).kind).toBe('mate');
    const f2 = 'r3k2r/ppp2ppp/8/3q4/8/2N5/PPP2PPP/R2QR1K1 w kq - 0 1';
    const b2 = cand(f2, 500, ['e1e8', 'a8e8', 'd1d5']), m2 = cand(f2, 200, ['d1d5', 'e8f8']);
    void b2; void m2;
    const f3 = '6k1/5ppp/8/3n4/8/1B6/5PPP/3QR1K1 w - - 0 1';
    const r = whyBetter(f3, cand(f3, 600, ['e1e8', 'g8h7', 'b3d5']), cand(f3, 300, ['b3d5', 'g7g6']));
    expect(r.kind).toBe('order');
    expect(r.tease).toMatch(/right idea.*order/i);
    expect(r.tease).not.toMatch(/Re8/);
    expect(r.full).toMatch(/Re8\+/);
    expect(r.full).toMatch(/check/);
  });
  it('compares what two trades win', () => {
    // The rook can take a pawn or a free knight.
    const fen = '6k1/5ppp/8/1p1R2n1/8/8/5PPP/6K1 w - - 0 1';
    const r = whyBetter(fen, cand(fen, 500, ['d5g5', 'h7h6']), cand(fen, 150, ['d5b5', 'g5e6']));
    expect(r.kind).toBe('trade');
    expect(r.full).toBe('Rxg5 wins a knight. Rxb5 only wins a pawn.');
    expect(r.tease).toBe('That wins a pawn. You can win more.');
  });
  it('says what a losing capture gives back', () => {
    const fen = '4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1';
    const r = whyBetter(fen, cand(fen, 700, ['d1d4', 'e8d7']), cand(fen, -200, ['d1d5', 'e6d5']));
    expect(r.full).toMatch(/Qxd5 loses the queen for a pawn/);
  });
  it('explains two ways to take back by what it does to your pawns or pieces', async () => {
    const fen = 'r1bqkbnr/1ppp1ppp/p1B5/4p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 4';
    const r = await judgeTry(e, fen, 'd7c6', 'b7c6');
    expect(['best', 'good', 'bad']).toContain(r.verdict);
    expect(r.full).toMatch(/dxc6|bxc6/);
    expect(words(r.full)).toBeLessThanOrEqual(22);
  }, 30000);
  it('never gives the answer away in the first hint, and stays short', async () => {
    const fens: [string, string, string][] = [
      ['r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'e1g1', 'a2a3'],
      ['rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'b8c6', 'd8g5'],
      ['r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 0 7', 'f1e1', 'h2h4'],
    ];
    for (const [f, b, m] of fens) {
      const r = await judgeTry(e, f, b, m);
      expect(r.tease).not.toContain(sanOf(f, b));
      for (const t of [r.tease, r.full]) { expect(words(t), t).toBeLessThanOrEqual(24); expect(t).not.toMatch(/undefined|Stockfish|engine/); expect(t).toMatch(/\.$/); }
    }
  }, 60000);
});

describe('judging against the engine', () => {
  it('a blunder is bad, the best move is best', async () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
    expect((await judgeTry(e, fen, 'b8c6', 'd8g5')).verdict).toBe('bad');
    expect((await judgeTry(e, fen, 'b8c6', 'b8c6')).verdict).toBe('best');
  }, 30000);
  it('any checkmate is best', async () => {
    const fen = '6k1/5ppp/8/8/8/8/8/R3R1K1 w - - 0 1';
    expect((await judgeTry(e, fen, 'a1a8', 'e1e8')).verdict).toBe('best');
  }, 30000);
  it('promoting to a rook is not the same as promoting to a queen', async () => {
    const fen = '8/P5k1/8/8/8/8/8/6K1 w - - 0 1';
    const r = await judgeTry(e, fen, 'a7a8q', 'a7a8n');
    expect(r.verdict).not.toBe('best');
  }, 30000);
});
