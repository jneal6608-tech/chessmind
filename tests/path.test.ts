import { describe, expect, it } from 'vitest';
import { LESSON_COURSES, LESSONS, lessonVideos, LESSON_COURSE_BY_ID } from '../src/data/courses';
import { PRINCIPLES } from '../src/data/principles';
import { THEORY_ENDGAMES } from '../src/data/endgames';
import { buildPath, levelIndex } from '../src/training/path';
import { TAG_THEME } from '../src/training/libraryThemes';
import { WEAKNESSES } from '../src/training/themes';
const done = (...ids: string[]) => Object.fromEntries(ids.map((id, i) => [id, { completedAt: i + 1, right: 1, total: 1, times: 1 }]));
describe('lesson courses', () => {
  it('hold every lesson and every endgame exactly once', () => {
    const ids = LESSONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PRINCIPLES) expect(ids, p.id).toContain(p.id);
    for (const e of THEORY_ENDGAMES) expect(ids, e.id).toContain(`e-${e.id}`);
  });
  it('have a title, a rule and a video for every lesson, and challenges the library can fill', () => {
    const lib = new Set([...TAG_THEME.map(([, t]) => t), 'advantage']);
    for (const l of LESSONS) {
      expect(l.title && l.rule, l.id).toBeTruthy();
      expect(lessonVideos(l).length, l.id).toBeGreaterThan(0);
      if (l.kind === 'tactic') expect(lib.has(l.practise[0]), l.id).toBe(true);
    }
    expect(LESSON_COURSES.every((c) => c.lessons.length > 1)).toBe(true);
  });
});
describe('your path', () => {
  const next = (p: ReturnType<typeof buildPath>) => p.find((s) => s.state === 'next')!;
  it('starts at your level when there are no games', () => {
    for (const r of [800, 1200, 1700, 2100]) expect(LESSON_COURSE_BY_ID.get(next(buildPath({ done: {}, weaknesses: [], rating: r })).lesson.courseId)!.level).toBe(levelIndex(r));
  });
  it('puts what your games show first, and says why', () => {
    const n = next(buildPath({ done: {}, weaknesses: ['rook_endgames'], rating: 1600 }));
    expect(n.lesson.fixes).toContain('rook_endgames');
    expect(n.why).toBe('Your games show it: rook endgames');
  });
  it('moves on when you finish a lesson, and never drops one', () => {
    const a = buildPath({ done: {}, weaknesses: ['missed_fork'], rating: 1200 });
    const first = next(a).lesson.id;
    const b = buildPath({ done: done(first), weaknesses: ['missed_fork'], rating: 1200 });
    expect(b[0]).toMatchObject({ state: 'done', lesson: { id: first } });
    expect(next(b).lesson.id).not.toBe(first);
    expect(new Set(b.map((s) => s.lesson.id)).size).toBe(LESSONS.length);
    expect(b.filter((s) => s.state === 'next')).toHaveLength(1);
  });
  it('uses the puzzles you miss too', () => {
    const p = buildPath({ done: {}, weaknesses: [], themes: [{ theme: 'deflection', label: 'Deflection', from: 'puzzles', why: 'You missed 7 of your last 12.', score: 100 }], rating: 1200 });
    expect(next(p)).toMatchObject({ lesson: { id: 't-deflection' }, why: 'You missed 7 of your last 12.' });
  });
  it('has a lesson for nearly every weakness the analysis can find', () => {
    const missing = WEAKNESSES.filter((w) => !LESSONS.some((l) => l.fixes.includes(w.key))).map((w) => w.key);
    expect(missing).toEqual([]);
  });
  it('is empty of "next" only when everything is done', () => {
    expect(buildPath({ done: done(...LESSONS.map((l) => l.id)), weaknesses: ['missed_fork'], rating: 1200 }).every((s) => s.state === 'done')).toBe(true);
  });
});
