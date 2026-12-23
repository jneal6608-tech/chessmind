import { describe, it, expect } from 'vitest';
import { tactic, answerWords, ideaShort, briefMove, gameSummary, flipPov, missed } from '../src/coach/brief';
import type { MoveAnalysis } from '../src/analysis/types';

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const base: MoveAnalysis = {
  ply: 20, color: 'w', san: '', uci: '', fenBefore: '', fenAfter: '', evalBefore: 0, evalAfter: 0, bestUci: '', bestSan: '', bestLine: [], bestLineUci: [],
  replyLine: [], replyLineUci: [], winLoss: 0, cpl: 0, accuracy: 100, cls: 'best', phase: 'middlegame', motifsBest: [], motifsReply: [], tags: [], depth: 12,
};
const FORK = '4k3/8/8/3N3r/8/8/8/4K3 w - - 0 1'; // Nf6+ (or Nc7+) hits the king and the rook

describe('what a move does, in a few words', () => {
  it('names a fork with both targets', () => {
    expect(tactic(FORK, 'd5f6', 'w')).toBe('forks their king and rook');
    expect(tactic(FORK, 'd5f6', 'b')).toBe('forks your king and rook');
  });
  it('names a free piece', () => expect(tactic('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', 'd1d5', 'w')).toBe('wins a free knight'));
  it('names an uneven trade by both pieces', () => expect(tactic('3rk3/8/8/6B1/8/8/8/4K3 w - - 0 1', 'g5d8', 'w')).toBe('wins a rook for a bishop'));
  it('counts what is really won when a trade follows', () => expect(tactic('4k3/2p5/3r4/8/8/8/3R4/3RK3 w - - 0 1', 'd2d6', 'w')).toBe('wins a pawn'));
  it('names mate', () => expect(tactic('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8', 'w')).toBe('is checkmate'));
  it('says nothing for a quiet move', () => expect(tactic('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3', 'w')).toBeNull());
  it('names a chance as a noun', () => {
    expect(missed(FORK, 'd5f6')).toBe('a fork');
    expect(missed('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', 'd1d5')).toBe('a free knight');
  });
});

describe('one short idea', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  it('speaks to you about your move and about them for theirs', () => {
    const fen = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    expect(ideaShort(fen, 'e1g1', true)).toMatch(/your king/i);
    expect(ideaShort(fen, 'e1g1', false)).toMatch(/their king/i);
  });
  it('explains a trade as a trade', () => expect(ideaShort('4k3/2p5/3r4/8/8/8/3R4/4K3 w - - 0 1', 'd2d6', true)).toBe('This trades rooks.'));
  it('is one sentence of at most 14 words', () => {
    for (const u of ['e2e4', 'g1f3', 'a2a3', 'h2h4', 'b1a3']) { const t = ideaShort(start, u, true); expect(words(t), t).toBeLessThanOrEqual(14); expect(t).toMatch(/^[A-Z].*\.$/); }
  });
  it('swaps sides', () => expect(flipPov('Your king is safe and they lose their queen.')).toBe('Their king is safe and you lose your queen.'));
});

describe('review comments', () => {
  it('a blunder: the verdict, what it loses, and never the better move', () => {
    // White's queen steps onto a square a pawn attacks.
    const m: MoveAnalysis = { ...base, cls: 'blunder', san: 'Qd5', uci: 'd1d5', fenBefore: '4k3/8/4p3/8/8/8/4K3/3Q4 w - - 0 1', fenAfter: '4k3/8/4p3/3Q4/8/8/4K3/8 b - - 1 1', bestUci: 'd1d4', bestSan: 'Qd4', bestLineUci: ['d1d4'], replyLineUci: ['e6d5'], replyLine: ['exd5'], winLoss: 60, evalBefore: 800, evalAfter: -200 };
    const c = briefMove(m, 'w');
    expect(c.headline).toBe('Qd5 is a blunder.');
    expect(c.body).toMatch(/exd5 wins the queen/);
    expect(c.body).not.toMatch(/Qd4/);
    expect(briefMove(m, 'b').body).toMatch(/exd5 wins the queen/);
  });
  it('a move that allows mate says so', () => {
    const m: MoveAnalysis = { ...base, cls: 'blunder', san: 'Kf1', uci: 'g1f1', fenBefore: '6k1/8/8/8/8/6q1/r7/6K1 w - - 0 1', fenAfter: '6k1/8/8/8/8/6q1/r7/5K2 b - - 1 1', bestUci: 'g1h1', bestSan: 'Kh1', replyLineUci: ['a2f2'], replyLine: ['Rf2#'], winLoss: 50, evalAfter: -10000 };
    expect(briefMove({ ...m, replyLineUci: ['g3g2'], replyLine: ['Qg2+'] }, 'w').body).toMatch(/checkmate/);
  });
  it('a good move with something better says there is a better move, without naming it', () => {
    const m: MoveAnalysis = { ...base, ply: 6, phase: 'opening', cls: 'good', san: 'd3', uci: 'd2d3', fenBefore: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', fenAfter: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R b KQkq - 0 4', bestUci: 'e1g1', bestSan: 'O-O', bestLineUci: ['e1g1'], winLoss: 4 };
    const c = briefMove(m, 'w');
    expect(c.body).toMatch(/better move/i);
    expect(c.body).not.toMatch(/O-O/);
  });
  it('counts what the losing capture took first', () => {
    const m: MoveAnalysis = { ...base, cls: 'blunder', san: 'Qxd5', uci: 'd1d5', fenBefore: '4k3/8/4p3/3p4/8/8/4K3/3Q4 w - - 0 1', fenAfter: '4k3/8/4p3/3Q4/8/8/4K3/8 b - - 0 1', bestUci: 'd1d4', bestSan: 'Qd4', bestLineUci: ['d1d4'], replyLineUci: ['e6d5'], replyLine: ['exd5'], winLoss: 60, evalBefore: 700, evalAfter: -200 };
    expect(briefMove(m, 'w').body).toBe('This loses the queen for a pawn.');
  });
  it('talks about a knight on the edge only when it is one', () => {
    const m: MoveAnalysis = { ...base, cls: 'inaccuracy', san: 'Rh3', uci: 'h1h3', fenBefore: '4k3/8/8/8/8/8/4K3/7R w - - 0 1', fenAfter: '4k3/8/8/8/8/7R/4K3/8 b - - 1 1', bestUci: 'e2e3', bestSan: 'Ke3', winLoss: 7, tags: [{ key: 'piece_placement', confidence: 0.5, why: '' }] as MoveAnalysis['tags'] };
    expect(briefMove(m, 'w').body).not.toMatch(/knight/);
  });
  it('fits in 22 words with no broken phrases, for every class and both sides', () => {
    const fens = [FORK, 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'];
    for (const f of fens) for (const cls of ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'forced'] as const) for (const u of ['w', 'b'] as const) {
      const [uci, san] = f === FORK ? ['d5f6', 'Nf6+'] : ['c4f7', 'Bxf7+'];
      const c = briefMove({ ...base, cls, uci, san, fenBefore: f, fenAfter: f, bestUci: f === FORK ? 'd5c7' : 'e1g1', bestSan: 'x', winLoss: 5 }, u);
      const t = `${c.headline} ${c.body}`;
      expect(words(t), t).toBeLessThanOrEqual(22);
      expect(t).not.toMatch(/allows it|allows the capture|uncertain|undefined|Stockfish|engine/i);
      expect(c.body, cls).toMatch(/\S/);
    }
  });
});

describe('game summary', () => {
  it('is two short sentences: how it went and what to look at', () => {
    const s = gameSummary({ won: false, acc: 70, oppAcc: 80, rating: 1100, blunders: 2, misses: 0, brilliant: 0, great: 1, opening: 'Caro-Kann' });
    expect(s.text).toMatch(/2 blunders/);
    expect(words(s.text)).toBeLessThanOrEqual(20);
    expect(gameSummary({ won: true, acc: 95, oppAcc: 80, rating: 1900, blunders: 0, misses: 0, brilliant: 0, great: 0 }).mood).toBe('cool');
  });
});

describe('pawn moves in the opening', () => {
  it('1.e4 is about the centre, a later e5 about space', () => {
    expect(ideaShort('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', true)).toBe('This fights for the centre.');
    expect(ideaShort('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'd2d4', false)).toBe('This fights for the centre.');
  });
});

describe('after a puzzle', () => {
  it('names the first move and what it does', () => {
    expect(answerWords(FORK, ['d5f6', 'e8e7', 'f6h5'])).toBe('Nf6+ forks their king and rook.');
    expect(answerWords('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', ['a1a8'])).toBe('Ra8# is checkmate.');
  });
  it('says what a quiet or sacrificing line ends with', () => {
    // 1.Re8+ Rxe8 2.Rxe8#
expect(answerWords('1r4k1/5ppp/8/4R3/8/8/8/4R1K1 w - - 0 1', ['e5e8', 'b8e8', 'e1e8'])).toBe('Re8+ leads to checkmate.');
  });
});
