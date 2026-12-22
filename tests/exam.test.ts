import { describe, it, expect } from 'vitest';
import { buildExam, SECTIONS } from '../src/training/exam';

describe('monthly exam', () => {
  it('has the promised number of positions in every section', () => {
    for (const level of [800, 1300, 2000]) {
      const list = buildExam('2026-12', level);
      for (const s of SECTIONS) expect(list.filter((x) => x.section === s.key).length, `${s.key} at ${level}`).toBe(s.n);
      expect(new Set(list.map((x) => x.ex.id)).size).toBe(16);
    }
  });
  it('is the same exam all month and another one next month', () => {
    const ids = (m: string) => buildExam(m, 1300).map((x) => x.ex.id).join();
    expect(ids('2026-12')).toBe(ids('2026-12'));
    expect(ids('2026-12')).not.toBe(ids('2027-01'));
  });
});
