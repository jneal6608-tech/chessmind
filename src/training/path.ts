// Your lesson path. The courses give the order for your level; what goes wrong
// in your own games and puzzles decides what jumps the queue, and why.
import { LESSON_COURSES, LESSON_COURSE_BY_ID, type CourseLevel, type LessonRef } from '../data/courses';
import type { LessonProgress } from '../store/lessons';
import type { WeakTheme } from './weakThemes';
import { WEAKNESS } from './themes';

export interface PathStep { lesson: LessonRef; state: 'done' | 'next' | 'open'; /** Why it is here, when your own games or puzzles put it here. */ why?: string }
export const levelIndex = (rating: number): CourseLevel => (rating < 1000 ? 0 : rating < 1500 ? 1 : rating < 1900 ? 2 : 3);

export function buildPath(i: { done: LessonProgress; weaknesses: string[]; themes?: WeakTheme[]; rating: number }): PathStep[] {
  const mine = levelIndex(i.rating);
  const all = LESSON_COURSES.flatMap((c) => c.lessons);
  const level = (l: LessonRef) => LESSON_COURSE_BY_ID.get(l.courseId)!.level;
  const done = all.filter((l) => i.done[l.id]).sort((a, b) => i.done[a.id].completedAt - i.done[b.id].completedAt);
  const open = all.filter((l) => !i.done[l.id]);

  // Lessons your games ask for, two per weakness, most costly weakness first.
  const urgent: PathStep[] = [];
  const take = (l: LessonRef | undefined, why: string) => { if (l && !urgent.some((u) => u.lesson === l)) urgent.push({ lesson: l, state: 'open', why }); };
  // Closest to your level first; nothing more than one level above you.
  const near = (ls: LessonRef[]) => ls.filter((l) => level(l) <= mine + 1).sort((a, b) => Math.abs(level(a) - mine) - Math.abs(level(b) - mine));
  for (const k of i.weaknesses) near(open.filter((l) => l.fixes.includes(k))).slice(0, 2).forEach((l) => take(l, `Your games show it: ${(WEAKNESS[k]?.label ?? k).toLowerCase()}`));
  for (const t of i.themes ?? []) take(open.find((l) => l.id === `t-${t.theme}` && level(l) <= mine + 1), t.why);

  // The rest of the path: your level, then up, then anything easier you skipped.
  const base = open.filter((l) => !urgent.some((u) => u.lesson === l)).sort((a, b) => rank(level(a), mine) - rank(level(b), mine));
  // Two for your weaknesses, one from the course, so the path keeps moving forward too.
  const queue: PathStep[] = [];
  const u = [...urgent], b = base.map((lesson): PathStep => ({ lesson, state: 'open' }));
  while (u.length || b.length) { queue.push(...u.splice(0, 2)); if (b.length) queue.push(b.shift()!); }
  if (queue[0]) queue[0].state = 'next';
  return [...done.map((lesson): PathStep => ({ lesson, state: 'done' })), ...queue];
}
const rank = (l: number, mine: number) => (l >= mine ? l - mine : 10 + mine - l);
