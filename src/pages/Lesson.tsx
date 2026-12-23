// ONE LESSON: watch the video, go through the idea on the board with the
// coach, then solve challenges at your level. Ideas, tactics and endgames all
// use this screen.
import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { BoardLayout, Panel, Page, Empty, Spinner, Bar } from '../ui/common';
import { Icon } from '../ui/Icon';
import { Board, type Arrow } from '../ui/Board';
import { MiniBoard } from '../ui/MiniBoard';
import { CoachSays, type Mood } from '../ui/Coach';
import { Explained } from '../ui/Explained';
import { VideoPlayer, VideoRow, useWatched } from '../ui/Video';
import { PuzzleSet } from '../ui/PuzzleSet';
import { Solver } from '../ui/Solver';
import { useCoach, type CoachState } from '../services/coach';
import { lineToWords, parseLine } from '../chess/language';
import type { AppData } from '../services/data';
import { PRINCIPLE_BY_ID, type Principle, type LessonStep } from '../data/principles';
import { LESSON_BY_ID, LESSON_COURSE_BY_ID, lessonVideos, type LessonRef } from '../data/courses';
import { THEORY_ENDGAMES } from '../data/endgames';
import { THEME_GUIDE } from '../data/themeGuides';
import { THEME_LABEL, WEAKNESS } from '../training/themes';
import { BANK_BY_ID } from '../training/bank';
import { decodePuzzle, loadNear, puzzleSet } from '../training/library';
import { buildPath } from '../training/path';
import { weakThemes } from '../training/weakThemes';
import { coachEngine } from '../engine/browser';
import { scoreOf, winPct, EngineCancelled } from '../engine/uci';
import { tryMove, uid, sanOf } from '../chess/util';
import { storyFor, tryIdea, type Verdict } from '../coach/teach';
import { levelFor } from '../coach/explain';
import { go } from '../services/router';
import { playSound } from '../services/sound';
import { recordLesson } from '../store/lessons';
import { attempts as ATT } from '../store/db';

const LEVEL_RATING = { club: 1300, advanced: 1600, expert: 1900 } as const;

/** Tactics lessons are built from the theme guide and three real puzzles. */
async function tacticLesson(theme: string, rating: number): Promise<Principle> {
  const g = THEME_GUIDE[theme];
  const easy = Math.min(rating, 1100);
  const pool = [...await loadNear(easy, 250)].filter((r) => r.themes.includes(theme) && r.moves.length <= 6).sort((a, b) => Number(b.theme === theme) - Number(a.theme === theme) || a.rating - b.rating);
  const rows = (pool.length >= 3 ? pool : [...pool, ...(await loadNear(rating, 400)).filter((r) => r.themes.includes(theme) && !pool.includes(r))]).slice(0, 12);
  const ex = rows.sort(() => Math.random() - 0.5).slice(0, 3).map(decodePuzzle);
  const name = THEME_LABEL[theme].toLowerCase();
  const sans = ex.map((e) => sanOf(e.fen, e.solution[0]));
  const arrow = (e: (typeof ex)[number]) => [`${e.solution[0].slice(0, 4)}:green`];
  const steps: LessonStep[] = [];
  if (ex[0]) {
    const st = storyFor(ex[0].fen, ex[0].solution, ex[0].fen.split(' ')[1] as 'w' | 'b', 'beginner');
    steps.push({ say: g.what, fen: ex[0].fen }, { say: `Here it is ${sans[0]}. ${st.steps.map((s) => s.text).join(' ')} Result: ${st.result}.`, arrows: arrow(ex[0]) });
  } else steps.push({ say: g.what });
  steps.push({ say: `How to spot it: ${g.spot}` });
  ex.slice(1).forEach((e, i) => steps.push({ say: i ? 'One more. Same idea, new position.' : `Ask yourself: ${g.ask.join(' ')}`, fen: e.fen, task: { prompt: `${e.fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move. Find the idea.`, answers: [sans[i + 1]], hint: g.ask[0], success: `Yes, ${name}. ${e.explanation[0].toUpperCase()}${e.explanation.slice(1)}.` } }));
  steps.push({ say: `The classic mistake: ${g.trap}${g.deeper ? ` ${g.deeper}` : ''}` });
  return { id: `t-${theme}`, title: THEME_LABEL[theme], category: 'Attack & defence', level: 'club', rule: g.what, steps, takeaways: [g.spot, ...g.ask], fixes: [], practise: [theme] };
}
function endgameLesson(id: string): Principle {
  const e = THEORY_ENDGAMES.find((x) => x.id === id)!;
  return { id: `e-${id}`, title: e.title, category: 'Endgames', level: 'club', rule: e.idea, steps: [{ say: e.idea, fen: e.fen }, ...e.steps.map((say) => ({ say }))], takeaways: e.steps, fixes: [], endgame: id };
}

type Stage = 'watch' | 'learn' | 'practise' | 'done';
export function LessonPage({ id, data }: { id: string; data: AppData }) {
  const l = LESSON_BY_ID.get(id);
  const coach = useCoach(data);
  const [p, setP] = useState<Principle | null>(() => (l?.kind === 'idea' ? PRINCIPLE_BY_ID.get(id)! : l?.kind === 'endgame' ? endgameLesson(id.slice(2)) : null));
  useEffect(() => { if (l?.kind === 'tactic') { let live = true; tacticLesson(id.slice(2), data.strength.rating).then((x) => { if (live) setP(x); }); return () => { live = false; }; } }, [id]);
  if (!l) return <Page title="Lessons" icon="learn"><Empty>Lesson not found. <a className="font-bold text-brass-300" href="#/learn">All lessons</a></Empty></Page>;
  if (!p || !coach) return <Page title={l.title} icon="learn"><Spinner /></Page>;
  return <Flow l={l} p={p} data={data} coach={coach} />;
}

function Flow({ l, p, data, coach }: { l: LessonRef; p: Principle; data: AppData; coach: CoachState }) {
  const videos = lessonVideos(l);
  const [seen] = useWatched();
  const [stage, setStage] = useState<Stage>(videos.length ? 'watch' : 'learn');
  const [vid, setVid] = useState(0);
  const [auto, setAuto] = useState(false);
  const [first, setFirst] = useState<{ right: number; total: number } | null>(null);
  const [set, setSet] = useState<{ right: number; total: number } | null>(null);
  const canPractise = l.kind === 'endgame' || l.practise.length > 0;
  const tabs = [...(videos.length ? [{ id: 'watch', label: 'Watch', icon: 'video' as const }] : []), { id: 'learn', label: 'Learn', icon: 'learn' as const }, ...(canPractise ? [{ id: 'practise', label: l.kind === 'endgame' ? 'Play it out' : 'Challenges', icon: 'target' as const }] : [])];
  const course = LESSON_COURSE_BY_ID.get(l.courseId)!;
  const head = { title: l.title, back: 'learn', tabs, tab: stage === 'done' ? '' : stage, onTab: (t: string) => setStage(t as Stage) };
  // Where this went wrong in your own games.
  const own = data.ownExercises.filter((e) => l.fixes.includes(e.weakness ?? '') || (l.kind === 'tactic' && e.theme === l.practise[0])).slice(0, 3);
  const after = () => setStage(canPractise ? 'practise' : 'done');

  if (stage === 'practise' && l.kind === 'endgame') return <Solver ex={BANK_BY_ID.get(`theory-${l.id.slice(2)}`)!} mode="endgame" title={l.title} icon="king" back={() => setStage('learn')} onNext={() => setStage('done')} />;
  if (stage === 'practise') return (
    <PuzzleSet data={data} mode="lesson" load={() => puzzleSet({ themes: l.practise, count: 5, rating: data.strength.rating, seen: new Set(data.attempts.map((a) => a.exerciseId)) })} onEnd={(right, total) => { setSet({ right, total }); setStage('done'); }}>
      {(s) => <BoardLayout board={s.board} panel={<Panel {...head} footer={s.footer}>{s.body}</Panel>} />}
    </PuzzleSet>
  );
  if (stage === 'learn') return <Steps p={p} data={data} words={coach.language.words} head={head} onEnd={(right, total) => { setFirst({ right, total }); after(); }} />;
  if (stage === 'done') {
    const path = buildPath({ done: { ...data.lessons, [l.id]: { completedAt: Date.now(), right: 0, total: 0, times: 1 } }, weaknesses: data.profile.top.map((w) => w.key), themes: weakThemes(coach.skills, data.attempts, 3), rating: data.strength.rating });
    const nxt = path.find((s) => s.state === 'next');
    const right = (first?.right ?? 0) + (set?.right ?? 0), total = (first?.total ?? 0) + (set?.total ?? 0);
    return (
      <Page title="Lesson complete" icon="trophy">
        <div className="card mx-auto max-w-xl p-5">
          <CoachSays mood={right === total ? 'cool' : 'happy'} size={64}><b className="text-base">{l.title}</b><p className="mt-1">{total ? `You solved ${right} of ${total} on the first try${right === total ? '. Clean!' : '. The ones you missed come back in your reviews.'}` : 'Now use it in your next game.'}</p></CoachSays>
          <h2 className="mt-5 font-extrabold">Remember</h2>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-200">{p.takeaways.map((t) => <li key={t}><Explained text={t} /></li>)}</ul>
          {own.length > 0 && <OwnPositions own={own} />}
          {nxt && <button className="btn btn-primary btn-lg mt-5 w-full" onClick={() => go(`learn/lesson/${nxt.lesson.id}`)}>Next: {nxt.lesson.title}</button>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn flex-1" onClick={() => go('learn')}>Your path</button>
            {l.fixes[0] && WEAKNESS[l.fixes[0]] && <button className="btn flex-1" onClick={() => go(`training/session/weakness/${l.fixes[0]}`)}>Train {WEAKNESS[l.fixes[0]].label.toLowerCase()}</button>}
            {p.endgame && l.kind === 'idea' && <button className="btn flex-1" onClick={() => go(`training/solve/theory-${p.endgame}`)}>Play the endgame</button>}
            <button className="btn flex-1" onClick={() => { setFirst(null); setSet(null); setStage('learn'); }}>Do it again</button>
          </div>
        </div>
      </Page>
    );
  }
  return (
    <BoardLayout
      board={<div className="p-2 wide:p-0"><VideoPlayer key={videos[vid].id} v={videos[vid]} autoplay={auto} /></div>}
      panel={(
        <Panel {...head} footer={<button className="btn btn-primary btn-lg w-full" onClick={() => setStage('learn')}>Start the lesson</button>}>
          <div className="text-xs font-bold text-ink-300">{course.title}</div>
          <p className="mt-1 text-lg font-extrabold leading-snug"><Explained text={l.rule} /></p>
          {own.length > 0 && <OwnPositions own={own} />}
          {videos.length > 1 && <div className="mt-4"><div className="label mb-1">More on this</div>{videos.map((v, k) => k !== vid && <VideoRow key={v.id} v={v} seen={seen.has(v.id)} onClick={() => { setVid(k); setAuto(true); }} />)}</div>}
        </Panel>
      )}
    />
  );
}
function OwnPositions({ own }: { own: AppData['ownExercises'] }) {
  return (
    <div className="mt-4"><div className="label mb-1.5">Where it happened in your games</div>
      <div className="grid grid-cols-3 gap-2">{own.map((e) => <button key={e.id} className="rounded-lg bg-ink-900 p-1.5 text-left hover:bg-ink-800" onClick={() => go(`training/solve/${e.id}`)}><MiniBoard fen={e.fen} orientation={e.fen.split(' ')[1] === 'w' ? 'white' : 'black'} theme="green" coords={false} /><span className="mt-1 block truncate text-xs font-bold">{e.played ? `You played ${sanOf(e.fen, e.played)}` : 'Solve it'}</span></button>)}</div></div>
  );
}

/** The position (FEN) for each step: a step without a position keeps the previous one. */
function positions(steps: LessonStep[]): string[] {
  let fen = new Chess().fen();
  return steps.map((s) => {
    if (s.fen) fen = new Chess(s.fen).fen();
    if (s.moves) { const c = new Chess(); for (const m of s.moves.split(' ')) c.move(m); fen = c.fen(); }
    return fen;
  });
}
/** The position before the last move of a step's line, and that move in SAN (for replaying it). */
function beforeLast(s: LessonStep): { fen: string; san: string; by: 'White' | 'Black' } | undefined {
  if (!s.moves) return undefined;
  const ms = s.moves.split(' ');
  const c = new Chess();
  for (const m of ms.slice(0, -1)) c.move(m);
  const by = c.turn() === 'w' ? 'White' : 'Black';
  const fen = c.fen();
  const san = c.move(ms[ms.length - 1]).san;
  return { fen, san, by };
}
function lastMoveOf(s: LessonStep): [string, string] | undefined {
  if (!s.moves) return undefined;
  const c = new Chess(); let last;
  for (const m of s.moves.split(' ')) last = c.move(m);
  return last ? [last.from, last.to] : undefined;
}

type Head = Pick<Parameters<typeof Panel>[0], 'title' | 'back' | 'tabs' | 'tab' | 'onTab'>;
/** The coach explains step by step on the board; some steps are "your move". */
function Steps({ p, data, words, head, onEnd }: { p: Principle; data: AppData; words: boolean; head: Head; onEnd: (right: number, total: number) => void }) {
  const level = levelFor(data.strength.rating, data.settings.coachLevel);
  const fens = useMemo(() => positions(p.steps), [p.id]);
  const [i, setI] = useState(0);
  const [fen, setFen] = useState(fens[0]);
  const [state, setState] = useState<'idle' | 'checking' | 'right' | 'wrong' | 'shown'>('idle');
  const [msg, setMsg] = useState('');
  const [why, setWhy] = useState<Verdict | null>(null);
  const [last, setLast] = useState<[string, string] | undefined>();
  // First-try result of each challenge step (step index -> solved first try?)
  const [results, setResults] = useState<Record<number, boolean>>({});
  const [tries, setTries] = useState(0);
  const t0 = useState(() => Date.now())[0];
  const step = p.steps[i];
  const prev = beforeLast(step);
  const [replaying, setReplaying] = useState(false);
  function replay() {
    if (!prev || replaying) return;
    setReplaying(true); setFen(prev.fen); setLast(undefined);
    setTimeout(() => { setFen(base); setLast(lastMoveOf(step)); setReplaying(false); playSound('move'); }, 1100);
  }
  const task = step.task;
  const base = fens[i];
  const side = new Chess(base).turn();
  useEffect(() => { setFen(base); setState('idle'); setMsg(''); setWhy(null); setLast(lastMoveOf(step)); setTries(0); }, [i]);
  function scoreTask(success: boolean) {
    if (i in results) return; // only the first attempt counts
    setResults((r) => ({ ...r, [i]: success }));
    void ATT.add({ id: uid(), exerciseId: `lesson:${p.id}:${i}`, date: Date.now(), success, timeMs: Date.now() - t0, theme: 'lesson', kind: 'lesson', rating: LEVEL_RATING[p.level], hints: 0, mode: 'lesson' });
  }

  const arrows: Arrow[] = state === 'right' || state === 'wrong' ? [] : (step.arrows ?? []).map((a) => {
    const [mv, color] = a.split(':');
    return { from: mv.slice(0, 2), to: mv.slice(2, 4), color: (color as Arrow['color']) ?? 'green' };
  });
  const highlights = Object.fromEntries((step.marks ?? []).map((m) => [m, 'hl-info' as const]));

  async function onMove(uci: string) {
    if (!task || state === 'checking' || state === 'right') return;
    const c = new Chess(base);
    const mv = tryMove(c, uci);
    if (!mv) return;
    setFen(c.fen()); setLast([mv.from, mv.to]); setWhy(null);
    if (task.answers.includes(mv.san)) { win(mv.san, mv.san === task.answers[0]); return; }
    // Not in the list: ask Stockfish whether it is just as good.
    setState('checking'); setMsg('Checking your move with Stockfish…');
    try {
      const best = (await coachEngine.analyze(base, { depth: 14 })).lines[0];
      const after = c.isGameOver() ? null : (await coachEngine.analyze(c.fen(), { depth: 13 })).lines[0];
      const wB = winPct(scoreOf(best)), wM = after ? winPct(-scoreOf(after)) : (c.isCheckmate() ? 100 : 50);
      if (wB - wM <= 3) { win(mv.san, false, true); return; }
      setState('wrong'); playSound('bad'); setTries((n) => n + 1); scoreTask(false);
      setMsg(`${mv.san} is not it. ${task.wrong ?? ''}`.trim());
      const v = await tryIdea(coachEngine, base, uci, level);
      setWhy(v);
    } catch (e) {
      if (!(e instanceof EngineCancelled)) { setState('wrong'); setMsg(`${mv.san} is not the move I was looking for. ${task.hint}`); }
    }
  }
  function win(san: string, main: boolean, engine = false) {
    setState('right'); playSound('good'); scoreTask(tries === 0);
    setMsg(main ? task!.success : engine ? `${san} works too: Stockfish rates it as good as the main idea. The lesson move was ${task!.answers[0]}. ${task!.success}` : `${san} is good too. ${task!.success}`);
  }
  function show() {
    scoreTask(false);
    const c = new Chess(base);
    const mv = c.move(task!.answers[0]);
    setFen(c.fen()); setLast([mv.from, mv.to]); setState('shown'); setWhy(null);
    setMsg(`The answer: ${mv.san}. ${task!.success}`);
  }
  function next() {
    if (i < p.steps.length - 1) setI(i + 1);
    else {
      const total = p.steps.filter((s) => s.task).length;
      const right = Object.values(results).filter(Boolean).length;
      void recordLesson(p.id, right, total);
      playSound('good'); onEnd(right, total);
    }
  }
  const mood: Mood = state === 'right' ? 'cool' : state === 'wrong' ? 'concerned' : state === 'checking' ? 'thinking' : task ? 'thinking' : 'neutral';
  const canGoOn = !task || state === 'right' || state === 'shown';

  return (
    <BoardLayout
      board={<Board fen={fen} orientation={side === 'w' ? 'white' : 'black'} movable={task && (state === 'idle' || state === 'wrong') && !replaying ? (side === 'w' ? 'white' : 'black') : 'none'}
        onMove={onMove} lastMove={last} arrows={arrows} highlights={highlights} theme={data.settings.boardTheme} coords={data.settings.showCoords} />}
      panel={(
        <Panel {...head} footer={(
          <div className="flex gap-2">
            <button className="btn" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Previous step">Back</button>
            {task && state === 'wrong' && <button className="btn flex-1" onClick={() => { setFen(base); setState('idle'); setMsg(`Hint: ${task.hint}`); setWhy(null); setLast(undefined); }}>Try again</button>}
            {task && !canGoOn && <button className="btn flex-1" onClick={show}>Show me</button>}
            {canGoOn && <button className="btn btn-primary flex-1" onClick={next}>{i < p.steps.length - 1 ? 'Next' : 'Finish'}</button>}
          </div>
        )}>
          <div className="mb-3 flex items-center gap-2"><Bar value={i + 1} max={p.steps.length} /><span className="shrink-0 text-xs text-ink-300 tabular-nums">{i + 1}/{p.steps.length}</span></div>
          <CoachSays mood={mood} size={56}>
            <Explained text={step.say} />
            {step.moves && words && <span className="mt-2 block text-xs text-ink-400">In words: {lineToWords(parseLine(step.moves)).join(' · ')}</span>}
          </CoachSays>
          {task && <div className="mt-3 flex items-center gap-3 rounded-lg bg-ink-900 p-3"><Icon name="target" size={28} /><span className="font-extrabold">{task.prompt}</span></div>}
          {prev && (state === 'idle' || !task) && (
            <div className="mt-3 flex items-center gap-2 rounded-lg bg-ink-900 px-3 py-2 text-sm">
              <span className="flex-1 text-ink-300">Last move: <b className="text-ink-100">{prev.san}</b> by {prev.by}</span>
              <button className="btn btn-sm" disabled={replaying || fen !== base} onClick={replay}>Replay it</button>
            </div>
          )}
          {msg && <div className={`mt-3 flex items-start gap-2 rounded-lg p-3 text-sm ${state === 'right' || state === 'shown' ? 'bg-brass-600/30' : state === 'wrong' ? 'bg-blunder/20' : 'bg-ink-900'}`}>{(state === 'right' || state === 'wrong') && <Icon name={state === 'right' ? 'check' : 'cross'} size={22} />}<span className="min-w-0 flex-1"><Explained text={msg} /></span></div>}
          {why && !why.ok && (
            <div className="mt-2 rounded-lg bg-ink-900 p-3 text-sm">
              <p className="text-ink-100"><Explained text={why.reason} /></p>
              <ol className="mt-1 space-y-0.5">{why.story.slice(0, 5).map((st, j) => <li key={j} className="text-ink-300"><span className="mr-1 text-ink-400">{j + 1}.</span><Explained text={st.text} /></li>)}</ol>
              <p className="mt-1 text-ink-300">Result: <b className="text-ink-100">{why.result}</b>.</p>
            </div>
          )}
        </Panel>
      )}
    />
  );
}
