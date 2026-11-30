// PUZZLES: rated puzzles (your puzzle rating moves with every first try),
// Puzzle Rush (3 strikes, against the clock), Pressure cooker (each puzzle
// with a nearly empty clock and a ticking sound) and themes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Page, Card, Spinner, Segmented } from '../ui/common';
import { LineChart, Line, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { useAppData, type AppData } from '../services/data';
import { useCoach } from '../services/coach';
import { PuzzleBoard, type PuzzleOutcome } from '../ui/PuzzleBoard';
import { Tile, Delta } from '../ui/coachUi';
import { CoachSays } from '../ui/Coach';
import { Explained } from '../ui/Explained';
import { attempts as AT, srs as SRS, kv } from '../store/db';
import { nextCard } from '../training/srs';
import { puzzleRating, stakes, glickoStep } from '../training/puzzleRating';
import { THEME_LABEL } from '../training/themes';
import { uid } from '../chess/util';
import { go } from '../services/router';
import { BANK } from '../training/bank';
import type { Exercise } from '../training/types';
import { rng } from '../training/drills';
import { THEME_GUIDE } from '../data/themeGuides';
import { playSound } from '../services/sound';

const TACTIC = (e: Exercise) => e.source === 'bank' && e.goal !== 'win' && e.goal !== 'draw' && e.solution.length > 0;

export function PuzzlesPage({ route }: { route: string[] }) {
  const [data] = useAppData();
  if (!data) return <Page title="Puzzles"><Spinner /></Page>;
  if (route[0] === 'rated') return <Rated data={data} />;
  if (route[0] === 'rush') return <Rush data={data} />;
  if (route[0] === 'pressure') return <Rated data={data} pressure />;
  return <Home data={data} />;
}

function Home({ data }: { data: AppData }) {
  const coach = useCoach(data);
  const [best, setBest] = useState<Record<string, number>>({});
  useEffect(() => { kv.get<Record<string, number>>('rushBest').then((b) => setBest(b ?? {})); }, []);
  const pr = coach?.puzzles;
  const daily = useMemo(() => {
    const day = Math.floor(Date.now() / 86400000);
    const level = Math.round((coach?.skills.anchor.rating ?? 1200) / 200) * 200; // stable all day
    const pool = BANK.filter((e) => TACTIC(e) && Math.abs(e.rating - level) < 250);
    const src = pool.length ? pool : BANK.filter(TACTIC);
    return src[day % src.length];
  }, [coach?.skills.anchor.rating]);
  const themes = Object.keys(THEME_LABEL).filter((t) => BANK.some((e) => e.theme === t && TACTIC(e)));
  const tr = coach?.skills.motifs ?? [];
  return (
    <Page title="Puzzles" subtitle="Rated puzzles move your puzzle rating, Rush is speed, Pressure cooker trains decisions with no time. Every position is engine-verified.">
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <Tile accent icon="🧩" title="Rated puzzles" sub="One wrong move fails it. Your rating moves with every first try." value={pr ? `${pr.rating}` : ''} onClick={() => go('puzzles/rated')} />
        <Tile icon="⚡" title="Puzzle Rush" sub="Solve as many as you can. Three strikes." value={best.rush5 ? `best ${best.rush5}` : ''} onClick={() => go('puzzles/rush')} />
        <Tile icon="⏱️" title="Pressure cooker" sub="Each puzzle on a nearly empty clock, with a tick." onClick={() => go('puzzles/pressure')} />
        <Tile icon="🔁" title="Your mistakes" sub="Positions from your own games." onClick={() => go('training/session/mistakes')} />
        <Tile icon="🪵" title="Woodpecker" sub="Same set, faster every cycle." onClick={() => go('train/woodpecker')} />
        <Tile icon="📅" title="Puzzle of the day" sub="Same one all day; a fresh one tomorrow." value={daily.rating} onClick={() => go(`training/solve/${daily.id}`)} />
      </div>
      {pr && pr.history.length > 1 && (
        <Card className="mt-4" title={`Puzzle rating ${pr.rating}`} right={<span className="text-xs text-ink-400">±{pr.rd} · best {pr.best} · {pr.games} rated</span>}>
          <div className="h-24"><ResponsiveContainer><LineChart data={pr.history.slice(-80)}><YAxis domain={['dataMin - 30', 'dataMax + 30']} hide /><Tooltip contentStyle={{ background: '#16181d', border: '1px solid #333845', fontSize: 12 }} labelFormatter={() => ''} formatter={(v) => [v, 'Rating']} /><Line dataKey="rating" stroke="#d4b06a" strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></div>
        </Card>
      )}
      <Card className="mt-5" title="Themes" right={<span className="text-xs text-ink-400">weakest first · learning mode with hints</span>}>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {themes.map((t) => ({ t, r: tr.find((x) => x.key.endsWith(t))?.rating ?? null })).sort((a, b) => (a.r ?? 9999) - (b.r ?? 9999)).map(({ t, r }) => {
            const n = BANK.filter((e) => e.theme === t && TACTIC(e)).length;
            const weak = r !== null && coach && r < coach.skills.anchor.rating - 40;
            return <button key={t} onClick={() => go(`training/session/tactics/${t}`)} className={`rounded-xl border px-3 py-2.5 text-left hover:border-brass-600 ${weak ? 'border-blunder/50 bg-blunder/5' : 'border-ink-700 bg-ink-900/50'}`}>
              <div className="text-sm font-semibold">{THEME_LABEL[t]}{weak ? <span className="ml-1 text-[10px] text-blunder">weak spot</span> : null}</div><div className="text-[11px] text-ink-400">{n} puzzles{r ? ` · you ${r}` : ''}</div></button>;
          })}
          <button onClick={() => go('training/session/egtactics')} className="rounded-xl border border-ink-700 bg-ink-900/50 px-3 py-2.5 text-left hover:border-brass-600"><div className="text-sm font-semibold">Endgame tactics</div><div className="text-[11px] text-ink-400">studies and endgame shots</div></button>
        </div>
      </Card>
    </Page>
  );
}

/** Pick the next rated puzzle: near your rating, not seen recently, favouring your weak themes. */
function nextPuzzle(data: AppData, rating: number, seen: Set<string>, weakThemes: string[], seed: number): Exercise {
  const r = rng(seed);
  const tried = new Set(data.attempts.filter((a) => a.mode === 'rated' || a.mode === 'pressure').map((a) => a.exerciseId));
  const pool = BANK.filter((e) => TACTIC(e) && !seen.has(e.id) && !tried.has(e.id));
  for (const w of [100, 200, 350, 700, 3000]) {
    const c = pool.filter((e) => Math.abs(e.rating - rating) <= w);
    if (c.length) {
      const weak = c.filter((e) => weakThemes.includes(e.theme));
      const src = weak.length && r() < 0.4 ? weak : c;
      return src[Math.floor(r() * src.length)];
    }
  }
  const any = BANK.filter(TACTIC);
  return any[Math.floor(r() * any.length)];
}

function Rated({ data, pressure }: { data: AppData; pressure?: boolean }) {
  const coach = useCoach(data);
  const [rating, setRating] = useState(() => puzzleRating(data.attempts, Math.max(600, (coach?.skills.anchor.rating ?? 1200) - 100)));
  const seen = useRef(new Set<string>());
  const [ex, setEx] = useState<Exercise | null>(null);
  const [res, setRes] = useState<(PuzzleOutcome & { delta: number }) | null>(null);
  const [streak, setStreak] = useState(0);
  // Retrying a missed puzzle is for learning: it doesn't change your rating.
  const [retryKey, setRetryKey] = useState(0);
  useEffect(() => setRetryKey(0), [ex?.id]);
  const [session, setSession] = useState({ n: 0, ok: 0, start: rating.rating });
  const weak = useMemo(() => (coach?.skills.motifs ?? []).filter((m) => m.rating !== null && m.rating < (coach?.skills.anchor.rating ?? 0)).map((m) => m.key.slice(3)).map((k) => ({ capture_hanging: 'capture_hanging', mate: 'mate_in_2' } as Record<string, string>)[k] ?? k), [coach]);
  useEffect(() => { setEx(nextPuzzle(data, rating.rating, seen.current, weak, Date.now())); }, []);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const nextRef = useRef<(() => void) | null>(null);
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && nextRef.current && (e.target as HTMLElement).tagName !== 'INPUT') { e.preventDefault(); nextRef.current(); } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  useEffect(() => {
    if (!pressure || !ex || res) return;
    tick.current = setInterval(() => playSound('tick'), 1000);
    return () => { if (tick.current) clearInterval(tick.current); };
  }, [ex?.id, !!res, pressure]);
  if (!ex) return <Page title="Rated puzzles"><Spinner /></Page>;
  const st = stakes(rating, ex.rating);
  const limit = pressure ? Math.max(8000, Math.min(25000, 6000 + ex.solution.length * 3500)) : undefined;
  async function done(r: PuzzleOutcome) {
    if (tick.current) clearInterval(tick.current);
    const after = glickoStep(rating.rating, rating.rd, ex!.rating, r.success ? 1 : 0);
    const delta = Math.round(after.rating - rating.rating);
    setRating({ ...rating, rating: Math.round(after.rating), rd: Math.round(after.rd), games: rating.games + 1 });
    setRes({ ...r, delta });
    setStreak(r.success ? streak + 1 : 0);
    setSession((s) => ({ ...s, n: s.n + 1, ok: s.ok + (r.success ? 1 : 0) }));
    seen.current.add(ex!.id);
    await AT.add({ id: uid(), exerciseId: ex!.id, date: Date.now(), success: r.success, timeMs: r.timeMs, theme: ex!.theme, kind: ex!.kind, rating: ex!.rating, hints: 0, mode: pressure ? 'pressure' : 'rated' });
    await SRS.put(nextCard(await SRS.get(ex!.id), ex!.id, r.success, r.timeMs));
  }
  const guide = THEME_GUIDE[ex.theme];
  const next = () => { setRes(null); setEx(nextPuzzle(data, rating.rating, seen.current, weak, Date.now())); };
  nextRef.current = res ? next : null;
  return (
    <div className="mx-auto w-full max-w-[1180px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <div className="mb-3 flex items-center justify-between px-2 sm:px-0">
        <div><a href="#/puzzles" className="text-xs text-ink-400">← Puzzles</a><h1 className="h-display text-xl sm:text-2xl">{pressure ? 'Pressure cooker' : 'Rated puzzles'}</h1></div>
        <div className="text-right"><div className="text-2xl font-semibold tabular-nums">{rating.rating} {res && <Delta v={res.delta} />}</div><div className="text-[11px] text-ink-400">puzzle rating · session {session.ok}/{session.n} · streak {streak}</div></div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        <div className="mx-auto w-full max-w-[min(100%,calc(100vh-170px))]"><PuzzleBoard key={ex.id + retryKey} ex={ex} onDone={retryKey ? () => undefined : done} theme={data.settings.boardTheme} coords={data.settings.showCoords} timeLimitMs={limit} /></div>
        <div className="space-y-3">
          {!res ? (
            <CoachSays mood="thinking" text={`${ex.prompt.startsWith('Your opponent') ? 'Your opponent just moved.' : ''} Find the best move for ${ex.fen.split(' ')[1] === 'w' ? 'White' : 'Black'}. Puzzle rating ${ex.rating}: +${st.win} if you solve it, ${st.loss} if not.${pressure ? ' The clock is running: decide.' : ''}`} />
          ) : (
            <>
              <CoachSays mood={res.success ? 'happy' : 'concerned'}>
                <b className={res.success ? 'text-good' : 'text-blunder'}>{res.success ? `Correct! +${res.delta}` : `Not this time. ${res.delta}`}</b>
                <p className="mt-1 text-ink-200"><Explained text={`${THEME_LABEL[ex.theme] ?? ex.theme}: ${ex.explanation}`} /></p>
                {!res.success && guide && <p className="mt-1 text-xs text-ink-300"><Explained text={`${guide.spot} Classic mistake: ${guide.trap}`} /></p>}
              </CoachSays>
              <div className="flex gap-2">
                <button className="btn btn-primary flex-1" onClick={next}>Next puzzle → <span className="text-[10px] opacity-60">Enter</span></button>
                {!res.success && <button className="btn" onClick={() => setRetryKey((k) => k + 1)}>Try again</button>}
                {!res.success && <button className="btn" onClick={() => go(`training/solve/${ex.id}`)}>Learn it</button>}
              </div>
            </>
          )}
          <Card><div className="text-xs text-ink-400">Theme hidden until you solve it, like a real game. {pressure ? 'Pressure puzzles count toward your puzzle rating too.' : 'Only first tries count. Missed puzzles return in your spaced-repetition reviews.'}</div></Card>
        </div>
      </div>
    </div>
  );
}

function Rush({ data }: { data: AppData }) {
  const [mode, setMode] = useState<'3' | '5' | 'survival'>('5');
  const [run, setRun] = useState<{ start: number; score: number; strikes: number; list: Exercise[]; i: number; over: boolean; marks: boolean[] } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [best, setBest] = useState<Record<string, number>>({});
  useEffect(() => { kv.get<Record<string, number>>('rushBest').then((b) => setBest(b ?? {})); }, []);
  useEffect(() => { if (!run || run.over) return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, [run?.over, !!run]);
  const limit = mode === 'survival' ? 0 : Number(mode) * 60000;
  const left = run && limit ? Math.max(0, limit - (now - run.start)) : 0;
  useEffect(() => { if (run && !run.over && limit && left <= 0) end(run); });
  function start() {
    const r = rng(Date.now());
    const pool = BANK.filter((e) => TACTIC(e) && e.solution.length <= 3);
    const list: Exercise[] = [];
    for (let k = 0; k < 80; k++) { const target = 600 + k * 45; const c = pool.filter((e) => Math.abs(e.rating - target) < 120 && !list.includes(e)); if (c.length) list.push(c[Math.floor(r() * c.length)]); }
    setRun({ start: Date.now(), score: 0, strikes: 0, list, i: 0, over: false, marks: [] });
  }
  async function end(r: NonNullable<typeof run>) {
    const key = mode === 'survival' ? 'rushS' : `rush${mode}`;
    const b = { ...best, [key]: Math.max(best[key] ?? 0, r.score) };
    setBest(b); await kv.set('rushBest', b);
    setRun({ ...r, over: true });
  }
  function done(o: PuzzleOutcome) {
    if (!run) return;
    const ex = run.list[run.i];
    void AT.add({ id: uid(), exerciseId: ex.id, date: Date.now(), success: o.success, timeMs: o.timeMs, theme: ex.theme, kind: ex.kind, rating: ex.rating, hints: 0, mode: 'rush' });
    const next = { ...run, score: run.score + (o.success ? 1 : 0), strikes: run.strikes + (o.success ? 0 : 1), i: run.i + 1, marks: [...run.marks, o.success] };
    setTimeout(() => { if (next.strikes >= 3 || next.i >= next.list.length) void end(next); else setRun(next); }, o.success ? 250 : 1500); // a miss shows the right move for a moment
  }
  const key = mode === 'survival' ? 'rushS' : `rush${mode}`;
  return (
    <div className="mx-auto w-full max-w-[1180px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <div className="mb-3 flex items-center justify-between px-2 sm:px-0">
        <div><a href="#/puzzles" className="text-xs text-ink-400">← Puzzles</a><h1 className="h-display text-xl sm:text-2xl">Puzzle Rush</h1></div>
        {run && !run.over && <div className="text-right"><div className="text-3xl font-semibold tabular-nums">{run.score}</div><div className="text-xs text-ink-400">{limit ? `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}` : 'survival'} · {'✕'.repeat(run.strikes)}{'○'.repeat(3 - run.strikes)}</div></div>}
      </div>
      {!run || run.over ? (
        <Card className="max-w-md mx-auto text-center">
          {run?.over && <><div className="h-display text-5xl">{run.score}</div><p className="text-ink-300">solved{run.score >= (best[key] ?? 0) && run.score > 0 ? ' · new personal best!' : ''}</p></>}
          <div className="mt-4"><Segmented value={mode} onChange={setMode} options={[{ value: '3', label: '3 min' }, { value: '5', label: '5 min' }, { value: 'survival', label: 'Survival' }]} /></div>
          <p className="mt-2 text-xs text-ink-400">Puzzles start easy and get harder. Three wrong answers end the run. Best: {best[key] ?? 0}</p>
          <button className="btn btn-primary mt-4 w-full py-3" onClick={start}>{run?.over ? 'Again' : 'Start'}</button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
          <div className="mx-auto w-full max-w-[min(100%,calc(100vh-170px))]"><PuzzleBoard key={run.i} ex={run.list[run.i]} onDone={done} theme={data.settings.boardTheme} coords={data.settings.showCoords} /></div>
          <Card><div className="flex flex-wrap gap-1">{run.marks.map((m, i) => <span key={i} className={`h-3 w-3 rounded-full ${m ? 'bg-good' : 'bg-blunder'}`} />)}</div><p className="mt-2 text-xs text-ink-400">Puzzle {run.i + 1} · rating {run.list[run.i].rating}</p></Card>
        </div>
      )}
    </div>
  );
}
