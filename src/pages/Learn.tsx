// LEARN: your lesson path (ordered by what your games and puzzles show) and
// every course by level.
import { useMemo, useState } from 'react';
import { Page, Card, Spinner, Bar, Empty, Segmented } from '../ui/common';
import { Icon } from '../ui/Icon';
import { CoachSays } from '../ui/Coach';
import { useAppData, type AppData } from '../services/data';
import { useCoach, type CoachState } from '../services/coach';
import { COURSE_LEVEL, LESSON_COURSES, LESSON_COURSE_BY_ID, LESSONS, lessonDepth, lessonVideos, type LessonCourse, type LessonRef } from '../data/courses';
import { PRINCIPLE_BY_ID } from '../data/principles';
import { buildPath, levelIndex, type PathStep } from '../training/path';
import { weakThemes } from '../training/weakThemes';
import { WEAKNESS } from '../training/themes';
import { go } from '../services/router';
import { LessonPage } from './Lesson';

/** Old addresses used categories; they map to the course that covers them. */
const CATEGORY_COURSE: Record<string, string> = { Thinking: 'habits', Openings: 'habits', 'Pawn structure': 'structures', Pieces: 'better-pieces', Strategy: 'trades', 'Attack & defence': 'attack', Endgames: 'pawn-endings' };

export function LearnPage({ route }: { route: string[] }) {
  const [data] = useAppData();
  const coach = useCoach(data);
  if (!data || !coach) return <Page title="Lessons" icon="learn"><Spinner /></Page>;
  const [a, b] = route;
  if (a === 'lesson' && b) return <LessonPage key={b} id={b} data={data} />;
  const course = a === 'course' ? LESSON_COURSE_BY_ID.get(b) : a === 'cat' ? LESSON_COURSE_BY_ID.get(CATEGORY_COURSE[b]) : undefined;
  if (course) return <CourseList course={course} data={data} />;
  if (a === 'courses') return <Courses data={data} />;
  if (a === 'for' && WEAKNESS[b]) return <ForWeakness k={b} data={data} />;
  return <PathHome data={data} coach={coach} />;
}
const isDone = (data: AppData, l: LessonRef) => !!data.lessons[l.id];

function PathHome({ data, coach }: { data: AppData; coach: CoachState }) {
  const path = useMemo(() => buildPath({ done: data.lessons, weaknesses: data.profile.top.map((w) => w.key), themes: weakThemes(coach.skills, data.attempts, 3), rating: data.strength.rating }), [data, coach]);
  const doneN = path.filter((s) => s.state === 'done').length;
  const next = path.find((s) => s.state === 'next');
  const [more, setMore] = useState(false);
  // The last two you finished, where you are now, and what follows.
  const shown = path.slice(Math.max(0, doneN - 2), doneN + (more ? 24 : 9));
  const mine = levelIndex(data.strength.rating);
  const open = LESSON_COURSES.filter((c) => c.lessons.some((l) => !isDone(data, l))).sort((x, y) => Math.abs(x.level - mine) - Math.abs(y.level - mine)).slice(0, 5);
  return (
    <Page title="Lessons" icon="learn" actions={<button className="btn" onClick={() => go('learn/courses')}><Icon name="books" size={22} />All courses</button>}>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <div className="flex items-end justify-between gap-3"><div><h2 className="text-lg font-extrabold">Your path</h2><p className="text-sm text-ink-300">{data.profile.top.length ? 'Ordered by what your games and puzzles show.' : 'Starts at your level. It changes as your games come in.'}</p></div><span className="shrink-0 text-sm font-bold tabular-nums text-ink-300">{doneN}/{LESSONS.length}</span></div>
          <div className="mt-3"><Bar value={doneN} max={LESSONS.length} /></div>
          {next && <NextUp step={next} data={data} />}
          <ol className="mt-4">{shown.map((s, i) => <PathRow key={s.lesson.id} s={s} i={i} last={i === shown.length - 1} />)}</ol>
          {doneN + 9 < path.length && !more && <button className="btn btn-ghost w-full" onClick={() => setMore(true)}>Show more of the path</button>}
        </Card>
        <div className="space-y-4">
          <Card title="Courses for you" right={<a href="#/learn/courses" className="text-sm font-bold text-brass-300">All courses</a>}>
            <div className="-mx-2">{open.map((c) => <CourseRow key={c.id} c={c} data={data} />)}</div>
          </Card>
          <Card title="More to learn">
            <div className="-mx-2">{([['book', 'Openings', '34 openings, line by line', 'openings'], ['king', 'Endgames', 'Play them out against Stockfish', 'train/endgames'], ['video', 'Videos', 'Matched to your weak spots', 'watch']] as const).map(([ic, t, s, p]) => <button key={p} className="row" onClick={() => go(p)}><Icon name={ic} size={30} /><span><span className="block font-extrabold">{t}</span><span className="block text-xs text-ink-300">{s}</span></span></button>)}</div>
          </Card>
        </div>
      </div>
    </Page>
  );
}
function NextUp({ step, data }: { step: PathStep; data: AppData }) {
  const l = step.lesson, v = lessonVideos(l)[0];
  const started = Object.keys(data.lessons).length > 0;
  return (
    <div className="mt-4 rounded-lg bg-ink-900 p-4">
      <CoachSays mood="happy" size={56}><b className="text-base">{l.title}</b><p className="mt-0.5">{step.why ? step.why.replace(/([^.])$/, '$1.') : started ? 'Next on your path.' : 'A good place to begin.'}</p></CoachSays>
      <div className="mt-3 flex flex-wrap items-center gap-3"><button className="btn btn-primary btn-lg min-w-52 flex-1" onClick={() => go(`learn/lesson/${l.id}`)}>{started ? 'Continue' : 'Start learning'}</button><span className="text-xs text-ink-300">{v ? `${v.minutes} min video, ` : ''}then the board</span></div>
    </div>
  );
}
function PathRow({ s, i, last }: { s: PathStep; i: number; last: boolean }) {
  const x = [0, 26, 40, 26, 0, 10][i % 6]; // the path winds
  const c = LESSON_COURSE_BY_ID.get(s.lesson.courseId)!;
  const ring = s.state === 'done' ? 'bg-brass-400 shadow-[0_4px_0_#5d9948]' : s.state === 'next' ? 'bg-[#f7c631] shadow-[0_4px_0_#b28c12] pulse' : 'bg-ink-600 shadow-[0_4px_0_#3a3734]';
  return (
    <li className="relative">
      {!last && <span aria-hidden className="absolute left-[calc(1.75rem-2px)] top-14 h-[calc(100%-2.5rem)] w-1 rounded bg-ink-700" style={{ transform: `translateX(${x}px)` }} />}
      <a href={`#/learn/lesson/${s.lesson.id}`} className="group flex items-center gap-4 rounded-lg py-2.5 pr-2 hover:bg-ink-800/60" style={{ paddingLeft: x }}>
        <span className={`relative z-10 grid h-14 w-14 shrink-0 place-items-center rounded-full ${ring}`}>{s.state === 'done' ? <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-label="Done"><path d="M5 13l4.5 4.5L19 7" /></svg> : <Icon name={s.lesson.kind === 'idea' ? c.icon : s.lesson.kind === 'endgame' ? 'king' : 'puzzle'} size={30} />}</span>
        <span className="min-w-0 flex-1"><span className="block font-extrabold leading-snug">{s.lesson.title}</span><span className={`block text-xs ${s.why && s.state !== 'done' ? 'font-bold text-mistake' : 'text-ink-300'}`}>{s.why && s.state !== 'done' ? s.why : c.title}</span></span>
      </a>
    </li>
  );
}
function CourseRow({ c, data }: { c: LessonCourse; data: AppData }) {
  const n = c.lessons.filter((l) => isDone(data, l)).length;
  return <button className="row" onClick={() => go(`learn/course/${c.id}`)}><Icon name={c.icon} size={34} /><span className="min-w-0 flex-1"><span className="flex justify-between gap-2"><span className="truncate font-extrabold">{c.title}</span><span className="text-xs text-ink-300 tabular-nums">{n}/{c.lessons.length}</span></span><span className="mt-1.5 block"><Bar value={n} max={c.lessons.length} /></span></span></button>;
}

function Courses({ data }: { data: AppData }) {
  const mine = levelIndex(data.strength.rating);
  const [lv, setLv] = useState<string>('all');
  return (
    <Page title="All courses" icon="books" actions={<button className="btn" onClick={() => go('learn')}>Your path</button>}>
      <Segmented value={lv} onChange={setLv} options={[{ value: 'all', label: 'All levels' }, ...COURSE_LEVEL.map((l, i) => ({ value: String(i), label: l.label }))]} />
      {COURSE_LEVEL.map((L, i) => (lv === 'all' || lv === String(i)) && (
        <section key={L.label} className="mt-6">
          <h2 className="mb-3 flex items-baseline gap-2 text-lg font-extrabold">{L.label}<span className="text-sm font-bold text-ink-300">{L.range}{i === mine ? ' · your level' : ''}</span></h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {LESSON_COURSES.filter((c) => c.level === i).map((c) => { const n = c.lessons.filter((l) => isDone(data, l)).length; return (
              <button key={c.id} className="card flex flex-col p-4 text-left" onClick={() => go(`learn/course/${c.id}`)}>
                <span className="flex items-center gap-3"><Icon name={c.icon} size={44} /><span className="min-w-0"><span className="block text-lg font-extrabold leading-tight">{c.title}</span><span className="text-xs text-ink-300">{c.lessons.length} lessons</span></span></span>
                <span className="mt-2 flex-1 text-sm text-ink-300">{c.blurb}</span>
                <span className="mt-3"><Bar value={n} max={c.lessons.length} /></span>
              </button>); })}
          </div>
        </section>
      ))}
    </Page>
  );
}
function LessonRow({ l, i, data, maxLine }: { l: LessonRef; i: number; data: AppData; maxLine: number }) {
  const r = data.lessons[l.id], deep = l.kind === 'idea' && lessonDepth(PRINCIPLE_BY_ID.get(l.id)) > maxLine;
  return (
    <a className="row" href={`#/learn/lesson/${l.id}`}>
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full font-extrabold ${r ? '' : 'bg-ink-700'}`}>{r ? <Icon name="check" size={34} /> : i + 1}</span>
      <span className="min-w-0 flex-1"><span className="block font-extrabold">{l.title}</span><span className="line-clamp-2 text-sm text-ink-300">{l.rule}</span>{deep && <span className="block text-xs text-mistake">Uses longer lines than you are used to. Tap any move to read it in words.</span>}</span>
      {r && r.total > 0 && <span className="text-xs text-ink-300 tabular-nums">{r.right}/{r.total}</span>}
    </a>
  );
}
function CourseList({ course, data }: { course: LessonCourse; data: AppData }) {
  const coach = useCoach(data);
  const n = course.lessons.filter((l) => isDone(data, l)).length;
  const next = course.lessons.find((l) => !isDone(data, l)) ?? course.lessons[0];
  return (
    <Page title={course.title} icon={course.icon} subtitle={`${COURSE_LEVEL[course.level].label} · ${course.blurb}`} actions={<button className="btn" onClick={() => go('learn/courses')}>All courses</button>}>
      <Card className="max-w-3xl"><div className="flex items-center gap-3"><Bar value={n} max={course.lessons.length} /><span className="shrink-0 text-sm tabular-nums text-ink-300">{n}/{course.lessons.length}</span><button className="btn btn-primary shrink-0" onClick={() => go(`learn/lesson/${next.id}`)}>{n === 0 ? 'Start' : n === course.lessons.length ? 'Review' : 'Continue'}</button></div>
        <div className="-mx-2 mt-3">{course.lessons.map((l, i) => <LessonRow key={l.id} l={l} i={i} data={data} maxLine={coach?.language.maxLine ?? 8} />)}</div></Card>
    </Page>
  );
}
function ForWeakness({ k, data }: { k: string; data: AppData }) {
  const coach = useCoach(data);
  const list = LESSONS.filter((l) => l.fixes.includes(k));
  return (
    <Page title={WEAKNESS[k].label} icon="target" subtitle={WEAKNESS[k].lesson} actions={<button className="btn btn-primary" onClick={() => go(`training/session/weakness/${k}`)}>Train it</button>}>
      <Card className="max-w-3xl" title="Lessons that fix this">{list.length ? <div className="-mx-2">{list.map((l, i) => <LessonRow key={l.id} l={l} i={i} data={data} maxLine={coach?.language.maxLine ?? 8} />)}</div> : <Empty>No lesson covers this yet. Train it with exercises instead.</Empty>}</Card>
    </Page>
  );
}
