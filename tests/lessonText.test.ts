import { describe, it, expect } from 'vitest';
import { PRINCIPLES } from '../src/data/principles';
import { THEORY_ENDGAMES } from '../src/data/endgames';
import { WEAKNESS } from '../src/training/themes';
import { THEME_GUIDE } from '../src/data/themeGuides';
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
describe('lesson texts are short enough to remember', () => {
  it('the coach never says more than 20 words at a time', () => {
    for (const p of PRINCIPLES) for (const s of p.steps) {
      for (const t of [s.say, s.task?.success, s.task?.hint, s.task?.wrong]) if (t) expect(words(t), `${p.id}: ${t}`).toBeLessThanOrEqual(20);
    }
    for (const [k, g] of Object.entries(THEME_GUIDE)) for (const t of [g.what, g.spot]) expect(words(t), `${k}: ${t}`).toBeLessThanOrEqual(20);
  });
  it('so are the endgame lessons and the advice on your habits', () => {
    for (const e of THEORY_ENDGAMES) for (const t of [e.idea, ...e.steps]) expect(words(t), `${e.id}: ${t}`).toBeLessThanOrEqual(20);
    for (const [k, w] of Object.entries(WEAKNESS)) expect(words(w.lesson), `${k}: ${w.lesson}`).toBeLessThanOrEqual(20);
  });
  it('talks like a person: no engine names or scores in what the coach says', () => {
    for (const p of PRINCIPLES) for (const s of p.steps) for (const t of [s.say, s.task?.success, s.task?.hint, s.task?.wrong]) if (t) expect(t).not.toMatch(/Stockfish|engine|[+-]\d\.\d/);
  });
  it('keeps the longer explanation behind More', () => {
    expect(PRINCIPLES.flatMap((p) => p.steps).filter((s) => s.more || s.task?.more).length).toBeGreaterThan(80);
  });
});
