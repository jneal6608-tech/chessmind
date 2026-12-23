import { describe, it, expect } from 'vitest';
import { buildHints } from '../src/coach/hints';
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const CASES: [string, string][] = [
  ['4k3/8/8/3N3r/8/8/8/4K3 w - - 0 1', 'd5f6'],
  ['6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8'],
  ['4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', 'd1d5'],
  ['3rk3/8/8/6B1/8/8/8/4K3 w - - 0 1', 'g5d8'],
  ['r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'e1g1'],
  ['r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'c4f7'],
];
describe('hints', () => {
  it('three short steps: the idea, the piece, the move', () => {
    for (const [f, u] of CASES) {
      const h = buildHints(f, u);
      expect(h).toHaveLength(3);
      for (const x of h) { expect(words(x.text), x.text).toBeLessThanOrEqual(16); expect(x.text).not.toMatch(/undefined|  /); expect(x.text).toMatch(/[.?!]$/); }
      expect(h[2].arrow).toEqual({ from: u.slice(0, 2), to: u.slice(2, 4) });
    }
  });
  it('the first two steps never point at the square of a quiet move', () => {
    const h = buildHints('4k3/8/8/3N3r/8/8/8/4K3 w - - 0 1', 'd5f6');
    expect(h[0].text + h[1].text).not.toMatch(/f6/);
    expect(h[0].text).toMatch(/two/i);
    expect(h[1].text).toMatch(/knight/);
  });
});
