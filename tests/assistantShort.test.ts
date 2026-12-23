import { describe, it, expect, afterAll } from 'vitest';
import { answer } from '../src/coach/assistant';
import { nodeEngine } from '../src/engine/node';
const e = nodeEngine();
afterAll(() => e.terminate());
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const F = ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 0 7'];
describe('Ask the coach answers like a person', () => {
  it('one or two short sentences, with the details in more', async () => {
    for (const f of F) for (const q of ['What is the best move here, and why?', 'What is my opponent threatening?', 'What is the plan in this position?', 'Who is better?', 'Is a6 good?', 'Is a3 good?']) {
      const r = await answer(e, f, q, 'intermediate');
      expect(words(r.text), `${q}: ${r.text}`).toBeLessThanOrEqual(28);
      expect(r.text, q).not.toMatch(/Stockfish|engine|depth|undefined|[+-]\d\.\d/);
      expect(r.more ?? '', q).not.toMatch(/undefined/);
    }
  }, 60000);
  it('names the threat and the best move', async () => {
    expect((await answer(e, F[1], 'What is my opponent threatening?', 'beginner')).text).toMatch(/Qxf7#/);
    expect((await answer(e, F[0], 'best move?', 'beginner')).text).toMatch(/Qxf7#/);
  }, 30000);
});
