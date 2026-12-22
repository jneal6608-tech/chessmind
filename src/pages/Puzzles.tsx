// PUZZLES: your level path (rated), Puzzle Rush, the daily puzzle, custom sets,
// single themes, opening puzzles and the Pressure cooker. All of them draw from
// the 40,000-puzzle library and lean toward the ideas you miss.
import { useEffect, useMemo, useRef, useState } from 'react';
import { BoardLayout, Panel, PlayerBar, Page, Spinner, Segmented, Bar } from '../ui/common';
import { Icon } from '../ui/Icon';
import { useAppData, type AppData } from '../services/data';
import { useCoach, type CoachState } from '../services/coach';
import { PuzzleBoard, type PuzzleOutcome } from '../ui/PuzzleBoard';
import { Board } from '../ui/Board';
import { MiniBoard } from '../ui/MiniBoard';
import { Delta } from '../ui/coachUi';
import { CoachSays } from '../ui/Coach';
import { Explained } from '../ui/Explained';
import { attempts as AT, kv } from '../store/db';
import { puzzleRating, stakes, glickoStep, RATED_MODES } from '../training/puzzleRating';
import { THEME_LABEL } from '../training/themes';
import { uid } from '../chess/util';
import { go } from '../services/router';
import type { Exercise } from '../training/types';
import { rng } from '../training/drills';
import { THEME_GUIDE } from '../data/themeGuides';
import { playSound } from '../services/sound';
import { chooseNext, decodePuzzle, loadBand, loadNear, loadOpeningPuzzles, rememberPuzzle, type LibRow } from '../training/library';
import { TAG_THEME } from '../training/libraryThemes';
import { recordAttempt } from '../training/record';
import { PATH_MODES, pathLevel } from '../training/puzzlePath';
import { weakThemes } from '../training/weakThemes';
import { coachEngine } from '../engine/browser';
import { storyFor, tryIdea, type Verdict } from '../coach/teach';
import { levelFor } from '../coach/explain';
import { COURSE_BY_ID } from '../data/repertoire';

export const PUZZLE_THEMES = [...new Set(TAG_THEME.map(([, t]) => t)), 'advantage'];
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const levelOf = (coach: CoachState | null, data: AppData) => coach?.skills.anchor.rating ?? data.strength.rating;
/** Your puzzle rating, starting a little under your playing level until it has settled. */
const myPuzzleRating = (data: AppData, coach: CoachState | null) => puzzleRating(data.attempts, Math.max(500, levelOf(coach, data) - 100));

export function PuzzlesPage({ route }: { route: string[] }) {
  const [data] = useAppData();
  const coach = useCoach(data);
  if (!data || !coach) return <Page title="Puzzles" icon="puzzle"><Spinner /></Page>;
  const [a, b] = route;
  if (a === 'rated') return <Solve key="rated" data={data} coach={coach} kind={{ title: 'Puzzles', mode: 'rated' }} />;
  if (a === 'pressure') return <Solve key="pressure" data={data} coach={coach} kind={{ title: 'Pressure cooker', mode: 'pressure' }} />;
  if (a === 'theme' && THEME_LABEL[b]) return <Solve key={b} data={data} coach={coach} kind={{ title: THEME_LABEL[b], mode: 'custom', themes: [b], back: 'puzzles/custom' }} />;
  if (a === 'opening' && COURSE_BY_ID.get(b)) return <Solve key={b} data={data} coach={coach} kind={{ title: `${COURSE_BY_ID.get(b)!.name} puzzles`, mode: 'custom', opening: b, back: `openings/course/${b}` }} />;
  if (a === 'custom') return <Custom data={data} coach={coach} />;
  if (a === 'rush') return <Rush data={data} coach={coach} />;
  if (a === 'daily') return <Daily data={data} coach={coach} />;
  return <Home data={data} coach={coach} />;
}

/* ------------------------------ Puzzles home ------------------------------ */
function Home({ data, coach }: { data: AppData; coach: CoachState }) {
  const [best, setBest] = useState<Record<string, number>>({});
  useEffect(() => { kv.get<Record<string, number>>('rushBest').then((b) => setBest(b ?? {})); }, []);
  const daily = useDaily(data, coach);
  const pr = myPuzzleRating(data, coach);
  const solved = data.attempts.filter((a) => PATH_MODES.has(a.mode) && a.success).length;
  const weak = weakThemes(coach.skills, data.attempts, 3);
  const due = data.exercises.filter((e) => { const c = data.cards.get(e.id); return c && c.due <= Date.now(); }).length;
  const side = daily?.today.fen.split(' ')[1];
  const Item = ({ icon, title, sub, value, path }: { icon: Parameters<typeof Icon>[0]['name']; title: string; sub: string; value?: string | number; path: string }) => (
    <button className="row" onClick={() => go(path)}><Icon name={icon} size={34} /><span className="min-w-0 flex-1"><span className="block font-extrabold">{title}</span><span className="block text-xs text-ink-300">{sub}</span></span>{value !== undefined && value !== '' && <span className="text-sm font-extrabold tabular-nums text-ink-200">{value}</span>}</button>
  );
  return (
    <BoardLayout
      above={<PlayerBar avatar={<Icon name="calendar" size={28} />} name="Daily puzzle" sub={daily ? `${side === 'w' ? 'White' : 'Black'} to move · ${daily.today.rating}` : 'Loading…'} right={<button className="btn btn-sm" onClick={() => go('puzzles/daily')}>Solve it</button>} />}
      board={daily ? <Board fen={daily.today.fen} orientation={side === 'b' ? 'black' : 'white'} movable="none" theme={data.settings.boardTheme} coords={data.settings.showCoords} lastMove={[daily.today.lastMove!.slice(0, 2), daily.today.lastMove!.slice(2, 4)]} /> : <MiniBoard theme={data.settings.boardTheme} coords={false} />}
      panel={(
        <Panel title="Puzzles" icon="puzzle" right={<span className="text-lg tabular-nums">{pr.rating}</span>}
          footer={<button className="btn btn-primary btn-lg w-full" onClick={() => go('puzzles/rated')}>Solve puzzles</button>}>
          <LevelPath solved={solved} />
          {weak.length > 0 && (
            <div className="mt-3 rounded-lg bg-ink-900 p-3">
              <div className="label">Your puzzles lean toward</div>
              <div className="mt-2 space-y-1.5">{weak.map((w) => <button key={w.theme} onClick={() => go(`puzzles/theme/${w.theme}`)} className="flex w-full items-center justify-between gap-2 text-left text-sm hover:text-white"><span><b>{w.label}</b><span className="block text-xs text-ink-400">{w.why}</span></span><span className="text-xs font-bold text-brass-300">Practise</span></button>)}</div>
            </div>
          )}
          <div className="mt-3">
            <Item icon="bolt" title="Puzzle Rush" sub="Solve as many as you can before three strikes" value={best.rush5 ? `Best ${best.rush5}` : ''} path="puzzles/rush" />
            <Item icon="sliders" title="Custom puzzles" sub="Pick the themes and the difficulty" path="puzzles/custom" />
            <Item icon="timer" title="Pressure cooker" sub="Every puzzle on a nearly empty clock" path="puzzles/pressure" />
            <Item icon="retry" title="Your mistakes" sub="Positions from your own games" value={data.ownExercises.length || ''} path="training/session/mistakes" />
            <Item icon="brain" title="Reviews due" sub="Missed puzzles, back before you forget them" value={due || ''} path="training/session/review" />
            <Item icon="cycle" title="Woodpecker" sub="The same set, faster every cycle" path="train/woodpecker" />
            <Item icon="king" title="Endgame tactics" sub="Breakthroughs, promotions and tricks with few pieces" path="training/session/egtactics" />
          </div>
          {pr.history.length > 1 && <RatingLine history={pr.history.slice(-80).map((h) => h.rating)} best={pr.best} games={pr.games} />}
        </Panel>
      )}
    />
  );
}

/** The five levels of your current tier, as a winding path. */
function LevelPath({ solved }: { solved: number }) {
  const p = pathLevel(solved);
  const first = p.level - p.step + 1;
  const steps = Array.from({ length: 5 }, (_, i) => first + i + (p.step > 5 ? p.step - 5 : 0));
  return (
    <div className="rounded-lg bg-ink-900 p-3">
      <div className="flex items-center justify-between"><span className="text-lg font-extrabold">{p.name}</span><span className="text-xs text-ink-300 tabular-nums">Level {p.level}</span></div>
      <svg viewBox="0 0 300 70" className="mt-1 w-full" role="img" aria-label={`Level ${p.level}, ${p.into} of ${p.need} solved`}>
        <path d="M30 45 C55 10 65 10 90 27 S130 62 150 45 S190 10 210 27 S250 62 270 40" fill="none" stroke="#3e3b38" strokeWidth="9" strokeLinecap="round" />
        {steps.map((l, i) => {
          const [x, y] = [[30, 45], [90, 27], [150, 45], [210, 27], [270, 40]][i];
          const done = l < p.level, now = l === p.level;
          return <g key={l}><circle cx={x} cy={y} r={now ? 19 : 15} fill={done ? '#81b64c' : now ? '#f7c631' : '#514e4a'} /><circle cx={x} cy={y - 2} r={now ? 15 : 12} fill={done ? '#95c25f' : now ? '#ffdb5c' : '#5f5b57'} />
            {done ? <path d={`M${x - 5} ${y - 2} l4 4 l7 -8`} stroke="#fff" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /> : <text x={x} y={y + 3} textAnchor="middle" fontSize="13" fontWeight="800" fill={now ? '#4a3a00' : '#d8d6d3'}>{l}</text>}</g>;
        })}
      </svg>
      <Bar value={p.into} max={p.need} />
      <div className="mt-1.5 text-xs text-ink-300">{p.need - p.into} more to reach level {p.level + 1}</div>
    </div>
  );
}
function RatingLine({ history, best, games }: { history: number[]; best: number; games: number }) {
  const lo = Math.min(...history) - 15, hi = Math.max(...history) + 15;
  const pts = history.map((v, i) => `${((i / (history.length - 1)) * 300).toFixed(1)},${(60 - ((v - lo) / (hi - lo)) * 56).toFixed(1)}`).join(' ');
  return (
    <div className="mt-3 rounded-lg bg-ink-900 p-3">
      <div className="flex justify-between text-xs text-ink-300"><span className="label">Puzzle rating</span><span className="tabular-nums">Best {best} · {games} rated</span></div>
      <svg viewBox="0 0 300 62" className="mt-2 w-full" preserveAspectRatio="none" role="img" aria-label={`From ${history[0]} to ${history[history.length - 1]}`}><polyline points={pts} fill="none" stroke="#81b64c" strokeWidth="2.5" vectorEffect="non-scaling-stroke" /></svg>
    </div>
  );
}

/* ------------------- One solving screen for every kind of puzzle ------------------- */
interface Kind { title: string; mode: 'rated' | 'pressure' | 'custom' | 'daily'; themes?: string[]; opening?: string; shift?: number; back?: string }

function Solve({ data, coach, kind }: { data: AppData; coach: CoachState; kind: Kind }) {
  const rated = RATED_MODES.has(kind.mode), pressure = kind.mode === 'pressure';
  const [rating, setRating] = useState(() => myPuzzleRating(data, coach));
  const weak = useMemo(() => weakThemes(coach.skills, data.attempts), []); // fixed for this session
  // Never repeat: everything you have ever tried counts as seen.
  const seen = useRef(new Set(data.attempts.map((a) => a.exerciseId)));
  const rand = useRef(rng(Date.now() % 2147483647));
  const token = useRef(0);
  const [ex, setEx] = useState<Exercise | null>(null);
  const [res, setRes] = useState<(PuzzleOutcome & { delta: number; hints: number }) | null>(null);
  const [hint, setHint] = useState(0);
  const [again, setAgain] = useState(0); // retries are for learning: they change nothing
  const [marks, setMarks] = useState<{ ok: boolean; ex: Exercise }[]>([]);
  const [solvedAtStart] = useState(() => data.attempts.filter((a) => PATH_MODES.has(a.mode) && a.success).length);
  const [empty, setEmpty] = useState('');
  const ok = marks.filter((m) => m.ok).length;
  const streak = (() => { let n = 0; for (let i = marks.length - 1; i >= 0 && marks[i].ok; i--) n++; return n; })();
  const level = levelFor(data.strength.rating, data.settings.coachLevel);

  async function next() {
    const mine = ++token.current;
    setRes(null); setHint(0); setAgain(0); setEx(null);
    const target = rating.rating + (kind.shift ?? 0);
    let pool: LibRow[];
    try { pool = kind.opening ? await loadOpeningPuzzles(kind.opening) : await loadNear(target, kind.themes ? 250 : 100); }
    catch { if (mine === token.current) setEmpty('These puzzles need a connection the first time. Try again when you are online.'); return; }
    if (mine !== token.current) return;
    if (kind.themes) pool = pool.filter((p) => p.themes.some((t) => kind.themes!.includes(t)));
    const o = { rating: target, weak: kind.themes ? [] : weak.map((w) => w.theme), rand: rand.current };
    // Every one solved: go round again, but not the ones from this session.
    const row = chooseNext(pool, { ...o, seen: seen.current }) ?? chooseNext(pool, { ...o, seen: new Set(marks.map((m) => m.ex.id)) }) ?? chooseNext(pool, { ...o, seen: new Set() });
    if (!row) { setEmpty('No puzzles match these choices.'); return; }
    setEmpty(''); setEx(decodePuzzle(row));
  }
  useEffect(() => { void next(); return () => { token.current++; }; }, []);

  const nextRef = useRef<(() => void) | null>(null);
  nextRef.current = res ? () => void next() : null;
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && nextRef.current && !/INPUT|BUTTON|A/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); nextRef.current(); } };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, []);
  useEffect(() => {
    if (!pressure || !ex || res) return;
    const t = setInterval(() => playSound('tick'), 1000);
    return () => clearInterval(t);
  }, [ex?.id, !!res, pressure]);

  async function done(r: PuzzleOutcome) {
    if (!ex) return;
    const clean = r.success && hint === 0;
    let delta = 0;
    if (rated) {
      const after = glickoStep(rating.rating, rating.rd, ex.rating, clean ? 1 : 0);
      delta = Math.round(after.rating) - rating.rating;
      setRating({ ...rating, rating: Math.round(after.rating), rd: Math.round(after.rd), games: rating.games + 1 });
    }
    setRes({ ...r, delta, hints: hint });
    setMarks((m) => [...m, { ok: clean, ex }]);
    seen.current.add(ex.id);
    await recordAttempt(ex, { success: r.success, timeMs: r.timeMs, hints: hint, mode: kind.mode });
  }

  const st = ex && rated ? stakes(rating, ex.rating) : null;
  const limit = pressure && ex ? Math.max(8000, Math.min(25000, 6000 + ex.solution.length * 3500)) : undefined;
  const side = ex?.fen.split(' ')[1];
  const path = pathLevel(solvedAtStart + marks.filter((m) => m.ok).length);
  return (
    <BoardLayout
      board={ex ? <PuzzleBoard key={ex.id + again} ex={ex} bare onDone={again ? () => undefined : done} hint={hint} theme={data.settings.boardTheme} coords={data.settings.showCoords} timeLimitMs={again ? undefined : limit} />
        : <div className="relative"><MiniBoard theme={data.settings.boardTheme} coords={false} />{!empty && <div className="absolute inset-0 grid place-items-center"><Spinner className="!h-8 !w-8" /></div>}</div>}
      panel={(
        <Panel title={kind.title} icon={pressure ? 'timer' : kind.opening ? 'book' : 'puzzle'} back={kind.back ?? 'puzzles'} right={kind.themes || kind.opening ? <span className="text-sm tabular-nums text-ink-300">{ok}/{marks.length}</span> : undefined}
          footer={res ? (
            <div className="flex gap-2 lg:block lg:space-y-2">
              <button className="btn btn-primary btn-lg flex-1 lg:w-full" onClick={() => void next()}>Next<span className="hidden lg:inline">puzzle</span></button>
              <div className="flex gap-2">
                {!res.success && <button className="btn flex-1" onClick={() => setAgain((k) => k + 1)}>Try again</button>}
                <button className="btn flex-1" onClick={() => go(`analysis/${encodeURIComponent(ex!.fen)}`)}>Analyse</button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button className="btn flex-1" disabled={!ex || hint >= 2} onClick={() => setHint((h) => h + 1)}><Icon name="bulb" size={20} />{hint ? 'Show the move' : 'Hint'}</button>
              {!rated && <button className="btn flex-1" disabled={!ex} onClick={() => void next()}>Skip</button>}
            </div>
          )}>
          {empty ? <div className="space-y-3 text-sm"><p>{empty}</p><button className="btn" onClick={() => void next()}>Try again</button></div> : (
            <>
              <div className={`flex items-center gap-3 rounded-lg p-3 ${res ? (res.success ? 'bg-brass-600/30' : 'bg-blunder/20') : 'bg-ink-900'}`}>
                {res ? <Icon name={res.success ? 'check' : 'cross'} size={34} /> : <span className={`h-8 w-8 rounded ring-2 ${side === 'b' ? 'bg-ink-950 ring-ink-500' : 'bg-white ring-white'}`} />}
                <span className="text-lg font-extrabold">{!ex ? 'Finding your next puzzle…' : res ? (res.success ? (res.hints ? 'Solved with a hint' : 'Correct!') : 'Incorrect') : `${side === 'w' ? 'White' : 'Black'} to move`}</span>
              </div>
              {rated && (
                <div className="mt-3 flex items-end justify-between">
                  <div><div className="text-4xl font-extrabold leading-none tabular-nums">{rating.rating}</div><div className="mt-1 text-xs text-ink-300">Puzzle rating</div></div>
                  <div className="text-right">{res ? <Delta v={res.delta} /> : st && <span className="text-xs font-bold tabular-nums"><span className="text-good">+{st.win}</span> <span className="text-ink-500">/</span> <span className="text-blunder">{st.loss}</span></span>}<div className="mt-1 text-xs text-ink-300">Streak {streak}</div></div>
                </div>
              )}
              {PATH_MODES.has(kind.mode) && !kind.themes && !kind.opening && <div className="mt-3"><div className="mb-1 flex justify-between text-xs text-ink-300"><span className="font-bold">{path.name}</span><span className="tabular-nums">{path.into}/{path.need}</span></div><Bar value={path.into} max={path.need} /></div>}
              <div className="mt-3">
                {ex && !res && <CoachSays mood="thinking">{hint ? <Explained text={THEME_GUIDE[ex.theme]?.ask[0] ?? 'Look at checks first, then captures, then threats.'} /> : pressure ? 'The clock is running. Checks, captures, threats, then decide.' : 'Your opponent just moved. What changed, and what did they leave behind?'}</CoachSays>}
                {ex && res && <Lesson key={ex.id} ex={ex} res={res} level={level} weak={weak.find((w) => w.theme === ex.theme)?.why} />}
              </div>
              {marks.length > 0 && (
                <div className="mt-4"><div className="label mb-1.5">This session</div>
                  <div className="flex flex-wrap gap-1.5">{marks.map((m, i) => <button key={i} title={`${THEME_LABEL[m.ex.theme] ?? ''} ${m.ex.rating}`} onClick={() => void openSaved(m.ex)}><Icon name={m.ok ? 'check' : 'cross'} size={22} /></button>)}</div></div>
              )}
              {rated && !res && <p className="mt-4 text-xs text-ink-400">The theme stays hidden until you answer, like in a real game. A hint counts as a miss for your rating.</p>}
            </>
          )}
        </Panel>
      )}
    />
  );
}
async function openSaved(ex: Exercise) { await rememberPuzzle(ex); go(`training/solve/${ex.id}`); }

/** What to take away: the idea, why your move failed, and why the answer works. */
function Lesson({ ex, res, level, weak }: { ex: Exercise; res: PuzzleOutcome & { delta: number }; level: ReturnType<typeof levelFor>; weak?: string }) {
  const [why, setWhy] = useState<Verdict | null>(null);
  const guide = THEME_GUIDE[ex.theme];
  const story = useMemo(() => storyFor(ex.fen, ex.solution, ex.fen.split(' ')[1] as 'w' | 'b', level), [ex.id]);
  useEffect(() => {
    if (!res.wrongMove || !res.wrongFen) return;
    let live = true;
    tryIdea(coachEngine, res.wrongFen, res.wrongMove, level).then((v) => { if (live) setWhy(v); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return (
    <div className="space-y-3">
      <CoachSays mood={res.success ? 'happy' : 'concerned'}>
        <b>{THEME_LABEL[ex.theme] ?? 'The idea'}</b>{guide && <p className="mt-1"><Explained text={guide.what} /></p>}
        {!res.success && weak && <p className="mt-1 font-bold">{weak} We'll keep coming back to it.</p>}
      </CoachSays>
      {!res.success && res.wrongMove && (
        <div className="rounded-lg bg-blunder/10 p-3 text-sm"><div className="label">Why your move doesn't work</div>{why ? <p className="mt-1"><Explained text={why.reason || `It ends with: ${why.result}.`} /></p> : <p className="mt-1 flex items-center gap-2 text-ink-300"><Spinner /> Checking it…</p>}</div>
      )}
      {story.steps.length > 0 && (
        <div className="rounded-lg bg-ink-900 p-3 text-sm"><div className="label">Why the answer works</div>
          <ol className="mt-1 space-y-1">{story.steps.map((s, i) => <li key={i}><span className="mr-1.5 text-ink-400">{i + 1}.</span><Explained text={s.text} /></li>)}</ol>
          <p className="mt-1.5 text-ink-300">Result: <b className="text-ink-100">{story.result}</b>.</p></div>
      )}
      {!res.success && guide && <div className="rounded-lg bg-ink-900 p-3 text-sm"><div className="label">Next time</div><p className="mt-1"><Explained text={guide.spot} /></p></div>}
    </div>
  );
}

/* ------------------------------ Custom puzzles ------------------------------ */
function Custom({ data, coach }: { data: AppData; coach: CoachState }) {
  const pr = myPuzzleRating(data, coach);
  const weak = weakThemes(coach.skills, data.attempts);
  const [themes, setThemes] = useState<string[]>([]);
  const [diff, setDiff] = useState<'-200' | '0' | '200' | '400'>('0');
  const [on, setOn] = useState(false);
  if (on) return <Solve data={data} coach={coach} kind={{ title: themes.length === 1 ? THEME_LABEL[themes[0]] : 'Custom puzzles', mode: 'custom', themes: themes.length ? themes : undefined, shift: Number(diff) }} />;
  const toggle = (t: string) => setThemes((l) => (l.includes(t) ? l.filter((x) => x !== t) : [...l, t]));
  const tries = (t: string) => data.attempts.filter((a) => a.theme === t && a.kind === 'tactic');
  return (
    <Page title="Custom puzzles" icon="sliders" subtitle="Pick what to work on. These don't change your puzzle rating.">
      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented value={diff} onChange={setDiff} options={[{ value: '-200', label: 'Easier' }, { value: '0', label: 'My level' }, { value: '200', label: 'Harder' }, { value: '400', label: 'Very hard' }]} />
          <span className="text-sm text-ink-300 tabular-nums">Around {pr.rating + Number(diff)}</span>
        </div>
        <div className="mt-5 flex items-center justify-between"><h2 className="font-extrabold">Themes</h2><div className="flex gap-2">{weak.length > 0 && <button className="btn btn-sm" onClick={() => setThemes(weak.map((w) => w.theme))}>My weak spots</button>}<button className="btn btn-sm btn-ghost" disabled={!themes.length} onClick={() => setThemes([])}>Clear</button></div></div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {PUZZLE_THEMES.map((t) => {
            const a = tries(t), good = a.filter((x) => x.success).length, w = weak.find((x) => x.theme === t), sel = themes.includes(t);
            return <button key={t} aria-pressed={sel} onClick={() => toggle(t)} className={`rounded-lg px-3 py-2.5 text-left ring-2 ${sel ? 'bg-brass-600/30 ring-brass-400' : 'bg-ink-900 ring-transparent hover:bg-ink-800'}`}><span className="block text-sm font-extrabold">{THEME_LABEL[t]}</span><span className={`block text-xs ${w ? 'text-mistake' : 'text-ink-400'}`}>{w ? 'Weak spot' : a.length ? `${good} of ${a.length} solved` : 'New'}</span></button>;
          })}
        </div>
      </div>
      <div className="sticky bottom-16 mt-4 lg:bottom-4"><button className="btn btn-primary btn-lg w-full" onClick={() => setOn(true)}>{themes.length ? `Start with ${themes.length === 1 ? THEME_LABEL[themes[0]].toLowerCase() : `${themes.length} themes`}` : 'Start with every theme'}</button></div>
    </Page>
  );
}

/* ------------------------------ Daily puzzle ------------------------------ */
interface DailyState { today: Exercise; days: { key: string; date: Date; ex: Exercise }[] }
/** One puzzle a day near your level. It is saved, so it stays the same even when your level moves. */
function useDaily(data: AppData, coach: CoachState): DailyState | null {
  const [s, setS] = useState<DailyState | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const saved = (await kv.get<Record<string, Exercise>>('dailyPuzzles')) ?? {};
      const rows = (await loadBand(levelOf(coach, data)).catch(() => loadNear(levelOf(coach, data)))).filter((r) => r.themes[0] !== 'mate_in_1');
      const days: DailyState['days'] = [];
      let changed = false;
      for (let i = 0; i < 7; i++) {
        const date = new Date(); date.setDate(date.getDate() - i);
        const key = dayKey(date);
        const n = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
        if (!saved[key]) { saved[key] = decodePuzzle(rows[(n * 7919) % rows.length]); changed = true; }
        days.push({ key, date, ex: saved[key] });
      }
      if (changed) await kv.set('dailyPuzzles', Object.fromEntries(Object.entries(saved).sort().slice(-14)));
      if (live) setS({ today: days[0].ex, days });
    })();
    return () => { live = false; };
  }, []);
  return s;
}
function Daily({ data, coach }: { data: AppData; coach: CoachState }) {
  const s = useDaily(data, coach);
  const [i, setI] = useState(0);
  const [again, setAgain] = useState(0);
  const [hint, setHint] = useState(0);
  const [res, setRes] = useState<PuzzleOutcome | null>(null);
  if (!s) return <Page title="Daily puzzle" icon="calendar"><Spinner /></Page>;
  const { ex, date } = s.days[i];
  const tried = (id: string) => data.attempts.filter((a) => a.exerciseId === id && a.mode === 'daily');
  const pick = (k: number) => { setI(k); setRes(null); setHint(0); setAgain((n) => n + 1); };
  const side = ex.fen.split(' ')[1];
  async function done(r: PuzzleOutcome) {
    setRes(r);
    if (!tried(ex.id).length) await recordAttempt(ex, { success: r.success, timeMs: r.timeMs, hints: hint, mode: 'daily' });
  }
  return (
    <BoardLayout
      board={<PuzzleBoard key={ex.id + again} ex={ex} bare hint={hint} onDone={done} theme={data.settings.boardTheme} coords={data.settings.showCoords} />}
      panel={(
        <Panel title="Daily puzzle" icon="calendar" back="puzzles" footer={res ? <div className="flex gap-2"><button className="btn flex-1" onClick={() => pick(i)}>Try again</button><button className="btn btn-primary flex-1" onClick={() => go('puzzles/rated')}>More puzzles</button></div> : <button className="btn w-full" disabled={hint >= 2} onClick={() => setHint(hint + 1)}><Icon name="bulb" size={20} />{hint ? 'Show the move' : 'Hint'}</button>}>
          <div className="text-sm text-ink-300">{date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <div className="mt-1 text-xl font-extrabold">{res ? (res.success ? 'Solved!' : 'Not this time') : `${side === 'w' ? 'White' : 'Black'} to move`}</div>
          <div className="mt-3">{res ? <Lesson key={ex.id + again} ex={ex} res={{ ...res, delta: 0 }} level={levelFor(data.strength.rating, data.settings.coachLevel)} /> : <CoachSays mood="thinking">{hint ? <Explained text={THEME_GUIDE[ex.theme]?.ask[0] ?? 'Checks, captures, threats.'} /> : 'Take your time with this one. Look at every check and capture before you move.'}</CoachSays>}</div>
          <div className="label mt-5 mb-1.5">Last seven days</div>
          <div className="grid grid-cols-7 gap-1.5">{s.days.map((d, k) => { const t = tried(d.ex.id); return <button key={d.key} onClick={() => pick(k)} aria-label={d.date.toDateString()} className={`flex flex-col items-center gap-1 rounded-md py-2 text-xs font-bold ${k === i ? 'bg-ink-700' : 'bg-ink-900 hover:bg-ink-800'}`}><span className="text-ink-300">{d.date.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>{t.length ? <Icon name={t.some((a) => a.success) ? 'check' : 'cross'} size={20} /> : <span className="grid h-5 place-items-center tabular-nums">{d.date.getDate()}</span>}</button>; })}</div>
        </Panel>
      )}
    />
  );
}

/* ------------------------------ Puzzle Rush ------------------------------ */
interface Run { start: number; score: number; strikes: number; i: number; over: boolean; marks: { ok: boolean; ex: Exercise }[] }
function Rush({ data, coach }: { data: AppData; coach: CoachState }) {
  const [mode, setMode] = useState<'3' | '5' | 'survival'>('5');
  const [run, setRun] = useState<Run | null>(null);
  const [loading, setLoading] = useState(false);
  const list = useRef<Exercise[]>([]);
  const [now, setNow] = useState(Date.now());
  const [best, setBest] = useState<Record<string, number>>({});
  const [newBest, setNewBest] = useState(false);
  useEffect(() => { kv.get<Record<string, number>>('rushBest').then((b) => setBest(b ?? {})); }, []);
  useEffect(() => { if (!run || run.over) return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, [run?.over, !!run]);
  const key = mode === 'survival' ? 'rushS' : `rush${mode}`;
  const limit = mode === 'survival' ? 0 : Number(mode) * 60000;
  const left = run && limit ? Math.max(0, limit - (now - run.start)) : 0;
  useEffect(() => { if (run && !run.over && limit && left <= 0) void end(run); });

  /** Puzzle k of a run: starts easy for you and climbs steadily. */
  async function ladder(from: number, to: number) {
    const base = Math.max(450, levelOf(coach, data) - 700), r = rng((Date.now() + from) % 2147483647);
    const used = new Set(list.current.map((e) => e.id));
    for (let k = from; k < to; k++) {
      const target = Math.min(2750, base + k * 32);
      const rows = (await loadBand(target).catch(() => loadNear(target))).filter((p) => p.moves.length <= 6);
      const near = rows.filter((p) => !used.has(p.id)).sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target)).slice(0, 60);
      if (!near.length) break;
      const p = near[Math.floor(r() * near.length)];
      used.add(p.id); list.current.push(decodePuzzle(p));
    }
  }
  async function start() {
    setLoading(true); setNewBest(false); list.current = [];
    await ladder(0, 12);
    setLoading(false); setNow(Date.now());
    setRun({ start: Date.now(), score: 0, strikes: 0, i: 0, over: false, marks: [] });
  }
  // Stay ahead of the player: always have the next puzzles ready.
  const filling = useRef(false);
  useEffect(() => {
    if (!run || run.over || filling.current || list.current.length - run.i > 8) return;
    filling.current = true;
    void ladder(list.current.length, list.current.length + 12).finally(() => { filling.current = false; });
  }, [run?.i]);
  async function end(r: Run) {
    if (r.over) return;
    setRun({ ...r, over: true });
    if (r.score > (best[key] ?? 0)) { const b = { ...best, [key]: r.score }; setNewBest(true); setBest(b); await kv.set('rushBest', b); }
  }
  const latest = useRef<Run | null>(null);
  latest.current = run;
  function done(o: PuzzleOutcome) {
    const r0 = latest.current;
    if (!r0 || r0.over) return;
    const ex = list.current[r0.i];
    void AT.add({ id: uid(), exerciseId: ex.id, date: Date.now(), success: o.success, timeMs: o.timeMs, theme: ex.theme, kind: ex.kind, rating: ex.rating, hints: 0, mode: 'rush' });
    setTimeout(() => {
      const r = latest.current;
      if (!r || r.over || r.start !== r0.start) return; // the clock ran out in the meantime
      const nextRun: Run = { ...r, score: r.score + (o.success ? 1 : 0), strikes: r.strikes + (o.success ? 0 : 1), i: r.i + 1, marks: [...r.marks, { ok: o.success, ex }] };
      if (nextRun.strikes >= 3 || !list.current[nextRun.i]) void end(nextRun); else setRun(nextRun);
    }, o.success ? 250 : 1500); // a miss shows the right move for a moment
  }
  const cur = run && !run.over ? list.current[run.i] : null;
  const misses = run?.marks.filter((m) => !m.ok) ?? [];
  return (
    <BoardLayout
      board={cur ? <PuzzleBoard key={run!.start + '-' + run!.i} ex={cur} bare onDone={done} theme={data.settings.boardTheme} coords={data.settings.showCoords} />
        : <Board fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" orientation="white" movable="none" theme={data.settings.boardTheme} coords={data.settings.showCoords} />}
      panel={(
        <Panel title="Puzzle Rush" icon="bolt" back="puzzles"
          footer={cur ? <button className="btn w-full" onClick={() => void end(run!)}>End run</button> : <button className="btn btn-primary btn-lg w-full" disabled={loading} onClick={() => void start()}>{loading ? <><Spinner /> Getting puzzles</> : run?.over ? 'Play again' : 'Play'}</button>}>
          {cur ? (
            <>
              <div className="flex items-center justify-between rounded-lg bg-ink-900 p-4">
                <div className="text-6xl font-extrabold leading-none tabular-nums">{run!.score}</div>
                <div className="text-right"><div className={`text-3xl font-extrabold tabular-nums ${limit && left < 20000 ? 'text-blunder' : ''}`}>{limit ? clock(left) : 'Survival'}</div><div className="mt-1 flex justify-end gap-1">{[0, 1, 2].map((k) => <span key={k} className={k < run!.strikes ? '' : 'opacity-25'}><Icon name="cross" size={24} /></span>)}</div></div>
              </div>
              <div className="mt-3 flex items-center gap-2 text-lg font-extrabold"><span className={`h-6 w-6 rounded ring-2 ${cur.fen.split(' ')[1] === 'b' ? 'bg-ink-950 ring-ink-500' : 'bg-white ring-white'}`} />{cur.fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move</div>
              <div className="mt-4 flex flex-wrap gap-1.5">{run!.marks.map((m, i) => <span key={i} className="text-center"><Icon name={m.ok ? 'check' : 'cross'} size={26} /><span className="block text-[10px] text-ink-400 tabular-nums">{m.ex.rating}</span></span>)}</div>
            </>
          ) : (
            <>
              {run?.over && (
                <div className="mb-4 rounded-lg bg-ink-900 p-4 text-center">
                  <div className="text-6xl font-extrabold tabular-nums">{run.score}</div><div className="mt-1 font-bold text-ink-300">{newBest ? 'New personal best!' : `Best ${best[key] ?? 0}`}</div>
                  {misses.length > 0 && <div className="mt-4 text-left"><div className="label mb-1">Learn from your misses</div>{misses.map((m) => <button key={m.ex.id} className="row !px-2" onClick={() => void openSaved(m.ex)}><Icon name="cross" size={24} /><span className="flex-1 text-sm font-bold">{THEME_LABEL[m.ex.theme] ?? 'Puzzle'}</span><span className="text-xs text-ink-300 tabular-nums">{m.ex.rating}</span></button>)}</div>}
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">{([['3', '3 min', 'rush3'], ['5', '5 min', 'rush5'], ['survival', 'Survival', 'rushS']] as const).map(([v, l, k]) => <button key={v} aria-pressed={mode === v} onClick={() => setMode(v)} className={`rounded-lg p-3 text-center ring-2 ${mode === v ? 'bg-ink-800 ring-brass-400' : 'bg-ink-900 ring-transparent hover:bg-ink-800'}`}><Icon name={v === '3' ? 'bullet' : v === '5' ? 'bolt' : 'shield'} size={32} /><span className="mt-1 block text-sm font-extrabold">{l}</span><span className="block text-xs text-ink-300">Best {best[k] ?? 0}</span></button>)}</div>
              <p className="mt-4 text-sm text-ink-300">Puzzles start easy and get harder. Three misses end the run{mode === 'survival' ? '. There is no clock.' : ', or when the clock hits zero.'}</p>
            </>
          )}
        </Panel>
      )}
    />
  );
}
