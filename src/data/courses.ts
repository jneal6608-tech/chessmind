// The lessons, grouped into courses by level. Three kinds of lesson share one
// screen: ideas (data/principles.ts), tactics (built from the theme guides and
// real puzzles) and endgames (data/endgames.ts, played out against Stockfish).
import type { IconName } from '../ui/Icon';
import { PRINCIPLE_BY_ID, type Principle } from './principles';
import { THEORY_ENDGAMES } from './endgames';
import { THEME_GUIDE } from './themeGuides';
import { THEME_LABEL, WEAKNESS } from '../training/themes';
import { videosFor, type Video } from './videos';

export interface LessonRef {
  /** "cct" for an idea, "t-fork" for a tactic, "e-lucena" for an endgame. */
  id: string;
  kind: 'idea' | 'tactic' | 'endgame';
  title: string;
  /** The rule in one sentence. */
  rule: string;
  /** Weaknesses this lesson helps with. */
  fixes: string[];
  /** Puzzle themes for the challenges at the end. */
  practise: string[];
  courseId: string;
}
export type CourseLevel = 0 | 1 | 2 | 3;
export const COURSE_LEVEL: { label: string; range: string }[] = [
  { label: 'Beginner', range: 'Up to 1000' }, { label: 'Intermediate', range: '1000 to 1500' }, { label: 'Advanced', range: '1500 to 1900' }, { label: 'Expert', range: '1900 and up' },
];
export interface LessonCourse { id: string; title: string; level: CourseLevel; icon: IconName; blurb: string; lessons: LessonRef[] }

const tacticFixes = (t: string) => Object.values(WEAKNESS).filter((w) => w.train.includes(t)).map((w) => w.key);
/** Endgame families that also help with a wider weakness. */
const ENDGAME_FIXES: Record<string, string[]> = { eg_mate: ['conversion'], eg_opposition: ['opposition', 'king_activity', 'promotion_technique'], eg_pawn: ['promotion_technique', 'king_activity'], eg_rook: ['rook_endgames', 'conversion'], eg_draw: ['holding_draws'], eg_queen: ['promotion_technique', 'conversion'] };
/** Library themes that can follow an endgame lesson. */
const LIBRARY_ENDGAMES = new Set(['eg_pawn', 'eg_rook', 'eg_queen', 'eg_minor']);

function ref(id: string, courseId: string): LessonRef {
  if (id.startsWith('t-')) {
    const t = id.slice(2);
    return { id, kind: 'tactic', title: THEME_LABEL[t], rule: THEME_GUIDE[t].what, fixes: tacticFixes(t), practise: [t], courseId };
  }
  if (id.startsWith('e-')) {
    const e = THEORY_ENDGAMES.find((x) => x.id === id.slice(2))!;
    return { id, kind: 'endgame', title: e.title, rule: e.idea, fixes: ENDGAME_FIXES[e.theme] ?? [], practise: e.theme === 'eg_opposition' ? ['eg_pawn'] : LIBRARY_ENDGAMES.has(e.theme) ? [e.theme] : [], courseId };
  }
  const p = PRINCIPLE_BY_ID.get(id)!;
  const known = (p.practise ?? []).filter((t) => t !== 'positional' && t !== 'opening');
  return { id, kind: 'idea', title: p.title, rule: p.rule, fixes: p.fixes, practise: known, courseId };
}
const course = (id: string, level: CourseLevel, title: string, icon: IconName, blurb: string, lessons: string): LessonCourse => ({ id, level, title, icon, blurb, lessons: lessons.split(' ').map((l) => ref(l, id)) });

export const LESSON_COURSES: LessonCourse[] = [
  course('habits', 0, 'Good habits', 'brain', 'What to do on every move, and how to start a game.', 'cct opening-tempo'),
  course('first-tactics', 0, 'Your first tactics', 'puzzle', 'The patterns that win most games at this level.', 't-capture_hanging t-fork t-pin t-skewer t-mate_in_1 t-back_rank'),
  course('basic-mates', 0, 'Finish the game', 'king', 'Turn an extra queen or rook into checkmate, every time.', 'e-two-rooks e-kq-k e-kr-k'),
  course('more-tactics', 1, 'Win more material', 'bolt', 'Two-move ideas: threats behind threats.', 't-discovered t-remove_defender t-trapped t-deflection t-double_check t-mate_in_2 t-defense'),
  course('better-pieces', 1, 'Pieces that work', 'knight', 'Give every piece a job.', 'worst-piece rooks outposts holes chain-base'),
  course('pawn-endings', 1, 'King and pawn endings', 'king', 'Count, take the opposition, promote.', 'king-active e-square-rule e-kp-6th e-kp-opposition-win e-kp-defend outside-passer e-outside-passer opposition'),
  course('calculate', 2, 'Calculate clearly', 'calc', 'See further by looking at the right moves.', 'calculation intermezzo t-intermezzo t-attraction t-mate_in_3 t-quiet'),
  course('structures', 2, 'Plans from pawn structure', 'map', 'Let the pawns tell you where to play.', 'structure-plans pawn-breaks space iqp minority'),
  course('attack', 2, 'Attack and defence', 'fire', 'When to go for the king, and how to hold on.', 'center-counter greek-gift t-king_attack t-sacrifice t-smothered defence'),
  course('trades', 2, 'The right trades', 'cycle', 'Which pieces to keep, and which to swap.', 'trading bad-bishop knight-bishop opposite-bishops'),
  course('rook-endings', 2, 'Rook endings', 'shield', 'The endings that come up most.', 'rook-behind e-rook-behind lucena-philidor e-lucena e-philidor'),
  course('mind', 2, "Read your opponent", 'eye', 'Stop their plans and manage your clock.', 'prophylaxis practical'),
  course('technique', 3, 'Winning technique', 'trophy', 'Squeeze a small edge until it wins.', 'two-weaknesses dont-hurry exchange-sac'),
  course('rare-tactics', 3, 'Rare tactics', 'spark', 'The shots most players miss.', 't-interference t-clearance t-xray t-zugzwang'),
  course('surprises', 3, 'Endgame surprises', 'star', 'Draws and wins that look impossible.', 'e-reti e-wrong-bishop e-q-vs-pawn'),
];
export const LESSONS: LessonRef[] = LESSON_COURSES.flatMap((c) => c.lessons);
export const LESSON_BY_ID = new Map(LESSONS.map((l) => [l.id, l]));
export const LESSON_COURSE_BY_ID = new Map(LESSON_COURSES.map((c) => [c.id, c]));

export function lessonVideos(l: LessonRef): Video[] {
  if (l.kind === 'tactic') return videosFor(`tactic:${l.id.slice(2)}`);
  if (l.kind === 'endgame') return videosFor(`endgame:${THEORY_ENDGAMES.find((e) => e.id === l.id.slice(2))!.theme}`);
  return videosFor(`lesson:${l.id}`);
}
/** How long the move sequences in a lesson are (half-moves): long ones need fluent notation and calculation. */
export function lessonDepth(p: Principle | undefined): number {
  return Math.max(0, ...(p?.steps ?? []).map((st) => (st.moves ? st.moves.trim().split(/\s+/).filter((x) => !/^\d+\.+$/.test(x)).length : 0)));
}
