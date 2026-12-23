import { describe, it, expect, afterAll } from 'vitest';
import { judge, whyBetter, judgeTry } from '../src/coach/better';
import { Chess } from 'chess.js';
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
    const f3 = '6k1/5pp1/7p/3n4/8/1B6/5PPP/3QR1K1 w - - 0 1';
    const r = whyBetter(f3, cand(f3, 600, ['e1e8', 'g8h7', 'b3d5']), cand(f3, 300, ['b3d5', 'g7g6']));
    expect(r.kind).toBe('order');
    expect(r.tease).toMatch(/right idea.*order/i);
    expect(r.tease).not.toMatch(/Re8/);
    expect(r.full).toMatch(/Re8\+/);
    expect(r.full).toMatch(/check/);
  });
  it('does not talk about order when nothing concrete changes', () => {
    // Both sides just develop: a different order loses nothing you could point at.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    expect(whyBetter(fen, cand(fen, 40, ['f1b5', 'g8f6', 'd2d3']), cand(fen, -10, ['d2d3', 'd7d6'])).kind).not.toBe('order');
  });
  it('does not call it a free piece when you took one first', () => {
    const fen = '3qk3/3n4/8/8/8/8/8/3RK3 w - - 0 1';
    const r = whyBetter(fen, cand(fen, 0, ['d1c1', 'd8e7']), cand(fen, -200, ['d1d7', 'd8d7']));
    expect(r.full).not.toMatch(/free/);
  });
  it('says a piece gets attacked, without claiming it is lost', () => {
    const fen = '4k3/8/6p1/8/2p5/1p6/8/3QK3 w - - 0 1';
    const r = whyBetter(fen, cand(fen, 500, ['d1d4', 'e8f7']), cand(fen, 380, ['d1f3', 'g6g5']));
    expect(r.full).not.toMatch(/in danger/);
  });
  it('does not blame your move for an answer the best move allows too', () => {
    const fen = 'r1bqkb1r/pp3ppp/2n2n2/4p1N1/2B5/8/PPPP1PPP/RNBQK2R b KQkq - 1 8';
    const r = whyBetter(fen, cand(fen, -2, ['f8c5', 'c4f7', 'e8e7']), cand(fen, -131, ['c8g4', 'c4f7', 'e8e7']));
    expect(r.kind).not.toBe('reply');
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

describe('trades and the score', () => {
  it('says a trade helps when you are ahead', () => {
    // A bishop up: trading rooks is the simple way.
    const fen = '1r1r2k1/5pp1/7p/8/8/8/1B1R1PPP/R5K1 w - - 0 1';
    const r = whyBetter(fen, cand(fen, 600, ['d2d8', 'b8d8', 'b2c3']), cand(fen, 480, ['d2c2', 'g8h7']));
    expect(r.full).toMatch(/^Rxd8\+ is better\. You are ahead/);
  });
  it('tells you what to do when both moves are fine', async () => {
    const r = await judgeTry(e, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', 'd2d4');
    expect(r.verdict).not.toBe('bad');
  }, 30000);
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

describe('when the answer is known (puzzles)', () => {
  // An engine that cannot see the sacrifice: it scores both first moves the same.
  const blind = (end: number) => ({ analyze: async (fen: string, o: { searchmoves?: string[] }) => ({ bestmove: '', lines: o.searchmoves
    ? o.searchmoves.map((u, i) => ({ multipv: i + 1, depth: 14, cp: 0, pv: [u] }))
    : [{ multipv: 1, depth: 14, cp: end, pv: [new Chess(fen).moves({ verbose: true })[0].lan] }] }) }) as unknown as Parameters<typeof judgeTry>[0];
  const fen = '1r4k1/5pp1/7p/8/8/1Q6/5PPP/4R1K1 w - - 0 1', line = ['b3b8'];
  it('judges against where the whole answer leads, not only the first move', async () => {
    expect((await judgeTry(blind(-900), fen, 'b3b8', 'h2h3', 14, line)).verdict).toBe('bad');
    expect((await judgeTry(blind(-900), fen, 'b3b8', 'h2h3')).verdict).toBe('best');
  });
  it('an answer that ends in mate beats a quiet move', async () => {
    const t = await judgeTry(blind(0), '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', 'e1e8', 'h2h3', 14, ['e1e8']);
    expect(t.verdict).toBe('bad');
    expect(t.kind).toBe('mate');
  });
});

describe('first moves', () => {
  it('a better centre pawn move is about the centre, not space', () => {
    const f = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const w = whyBetter(f, { uci: 'e2e4', san: 'e4', cp: 30, pv: ['e2e4', 'e7e5'] }, { uci: 'f2f3', san: 'f3', cp: -60, pv: ['f2f3', 'e7e5'] });
    expect(w.tease + w.full).toMatch(/centre/);
    expect(w.tease + w.full).not.toMatch(/space/);
  });
});

describe('the right idea in the wrong order, into a mate', () => {
  it('says it is checkmate', () => {
    const f = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
    const w = whyBetter(f, { uci: 'g7g6', san: 'g6', cp: 20, pv: ['g7g6', 'h5f3', 'g8f6'] }, { uci: 'g8f6', san: 'Nf6', cp: -9999, pv: ['g8f6', 'h5f7'] });
    expect(w.full).toBe('Right idea, wrong order. g6 comes first: after Nf6 at once, Qxf7# is checkmate.');
    expect(w.tease).toBe('That allows a checkmate. Another move has to come first.');
  });
});

describe('a fork explains more than the pawn it wins', () => {
  it('names the fork when that is how your move loses material', () => {
    const f = 'r1bqkb1r/pp3ppp/2n2n2/4p1N1/2B5/8/PPPP1PPP/RNBQK2R b KQkq - 1 8';
    const w = whyBetter(f, { uci: 'f8c5', san: 'Bc5', cp: -20, pv: ['f8c5', 'c4f7', 'e8e7', 'f7b3', 'h8f8'] }, { uci: 'h7h6', san: 'h6', cp: -350, pv: ['h7h6', 'g5f7', 'd8d4', 'f7h8', 'd4c4'] });
    expect(w.full).toBe('After h6, Nxf7 forks your rook and queen. Bc5 avoids that.');
  });
});

describe('a plain loss is counted, not described by its first capture', () => {
  it('gives the whole material story when the reply is no real tactic', () => {
    const f = 'N1b3nr/ppBk1ppp/2nbp3/3p4/8/2q1pN2/P1P1BPPP/1R1Q1K1R w - - 2 13';
    const w = whyBetter(f, { uci: 'c7d6', san: 'Bxd6', cp: 246, pv: ['c7d6', 'd7d6', 'b1b3', 'c3a5', 'c2c4'] }, { uci: 'c7b6', san: 'Bb6', cp: -5, pv: ['c7b6', 'a7b6', 'b1b3', 'c3c5', 'b3b5', 'c5a3'] });
    expect(w.full).toBe('Bxd6 trades evenly. Bb6 loses a bishop.');
  });
});
