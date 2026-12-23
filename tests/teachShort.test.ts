import { describe, it, expect } from 'vitest';
import { Chess } from 'chess.js';
import { COURSES } from '../src/data/repertoire';
import { teachMove, shorten } from '../src/openings/teachLine';
import { tryMove } from '../src/chess/util';
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
describe('what the coach says about an opening move', () => {
  it('keeps whole sentences and never cuts one in half', () => {
    expect(shorten('A short note.')).toBe('A short note.');
    expect(shorten('One two three four five six seven eight nine ten. One two three four five six seven eight nine ten eleven.')).toBe('One two three four five six seven eight nine ten.');
    expect(shorten('One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty more.')).toBe('');
  });
  it('is short for every move of every course line, with the rest in more', () => {
    let full = 0;
    for (const c of COURSES) for (const l of c.lines) {
      const g = new Chess();
      for (const [i, san] of l.san.split(/\s+/).filter((x) => !/^\d+\.+$/.test(x)).map((x) => x.replace(/^\d+\.+/, '')).entries()) {
        const u = new Chess(g.fen()).move(san).lan;
        const t = teachMove(g.fen(), u, c.color, l.notes?.[i]);
        expect(words(t.text), `${c.id} ${t.san}: ${t.text}`).toBeLessThanOrEqual(20);
        expect(words(t.clue), `${c.id} ${t.san}: ${t.clue}`).toBeLessThanOrEqual(20);
        expect(t.text).toMatch(/\S/);
        if (t.more) full++;
        tryMove(g, u);
      }
    }
    expect(full).toBeGreaterThan(50);
  }, 60000);
});
