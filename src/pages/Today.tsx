// TODAY: everything you need to decide what to do, on one screen. What
// happened since you were last here, a plan that fits your time, your weak
// spots by kind (skill, situation, square, file, opening line, endgame type,
// tactic, habit), what you're good at, discoveries, ratings and the road to
// your target.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import { Card, Spinner, Segmented, Bar, fmtDate } from '../ui/common';
import { Icon, type IconName } from '../ui/Icon';
import { MiniBoard } from '../ui/MiniBoard';
import { GameRow } from '../ui/GameRow';
import { ClassMark } from '../ui/ClassMark';
import { useAppData, type AppData } from '../services/data';
import { useCoach, type CoachState } from '../services/coach';
import { CoachSays } from '../ui/Coach';
import { SlotCard, SkillBar, Delta } from '../ui/coachUi';
import { go } from '../services/router';
import { saveSettings } from '../store/settings';
import { syncChessCom, subscribeSync, type SyncStatus } from '../sync/session';
import { daily as DAILY, kv, exportAll, type DailySession } from '../store/db';
import { download } from '../services/importer';
import { todayKey, activityStreak } from '../training/daily';
import { buildPath, type PathStep } from '../training/path';
import { weakThemes } from '../training/weakThemes';
import { BANK } from '../training/bank';
import { PRINCIPLE_BY_ID } from '../data/principles';
import { THEORY_ENDGAMES } from '../data/endgames';
import type { LessonRef } from '../data/courses';
import type { GameRecord } from '../analysis/types';
import { SHADOW_TARGET, grade } from '../analysis/insights';
import { scoreFor } from '../analysis/strength';
import { sanOf, tryMove, START_FEN } from '../chess/util';
import { subscribeQueue, etaText, type QueueStatus } from '../services/analysisQueue';

interface Task { label: string; why: string; minutes: number; path: string; icon: IconName }

/** Lower-case a title for a sentence, but keep chess notation (Nf3, O-O) as it is. */
const lc = (x: string) => (/[KQRBN][a-h1-8x]|O-O|\d\./.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1));

function buildPlan(d: AppData, c: CoachState, minutes: number, next?: PathStep): Task[] {
  const t: Task[] = [];
  const recentLoss = c.recap?.games.filter((g) => g.analysis && scoreFor(g) === 0).pop() ?? d.games.filter((g) => g.analysis && scoreFor(g) === 0 && Date.now() - g.date < 3 * 86400000).pop();
  if (recentLoss) t.push({ icon: 'retry', label: `Learn from your loss vs ${recentLoss.opponent.name}`, why: 'Retry the moves that decided it, while you still remember the game.', minutes: 5, path: `review/${recentLoss.id}/learn` });
  const w = c.weaknesses[0];
  if (w) t.push({ icon: 'target', label: `Weak spot #1: ${w.title}`, why: `${w.category} · ${w.action.label}`, minutes: 7, path: w.action.path });
  const due = d.exercises.filter((e) => { const k = d.cards.get(e.id); return k && k.due <= Date.now(); }).length;
  if (due) t.push({ icon: 'brain', label: `${Math.min(due, 10)} positions due for review`, why: 'Spaced repetition: they come back right before you would forget them.', minutes: 4, path: 'training/session/review' });
  t.push({ icon: 'puzzle', label: 'Rated puzzles', why: `Puzzle rating ${c.puzzles.rating}${c.puzzles.games ? '' : ' (provisional)'}: tactics are the fastest way up below 2200.`, minutes: minutes >= 20 ? 8 : 5, path: 'puzzles/rated' });
  const drills = ['vision', 'imagination', 'calculation'].map((k) => c.skills.core.find((s) => s.key === k)!).sort((a, b) => (a.rating ?? 0) - (b.rating ?? 0));
  const dr = drills[0];
  t.push({ icon: dr.key === 'vision' ? 'eye' : dr.key === 'imagination' ? 'spark' : 'calc', label: `${dr.label} drill`, why: dr.rating === null ? `No ${dr.label.toLowerCase()} rating yet: let's measure it.` : `Your ${dr.label.toLowerCase()} is ${dr.rating}.`, minutes: 3, path: dr.key === 'calculation' ? 'train/visualize' : `train/${dr.key}` });
  if (c.language.level <= 3) t.push({ icon: 'letters', label: 'Chess language: 2 minutes', why: c.language.text, minutes: 2, path: 'train/language' });
  if (minutes >= 20 && c.weaknesses[1]) t.push({ icon: 'target', label: `Weak spot #2: ${c.weaknesses[1].title}`, why: `${c.weaknesses[1].category} · ${c.weaknesses[1].action.label}`, minutes: 6, path: c.weaknesses[1].action.path });
  if (minutes >= 45 && next) t.push({ icon: 'learn', label: `Lesson: ${next.lesson.title}`, why: next.why ?? 'Next on your lesson path.', minutes: 10, path: `learn/lesson/${next.lesson.id}` });
  // On a losing streak, the coach swaps the game for a calm review (tilt guard).
  if (minutes >= 45) t.push(c.tilt.warning && recentLoss ? { icon: 'review', label: 'Instead of another game: deep-dive your last loss', why: 'Tilt guard: games after a losing streak go worse for you.', minutes: 15, path: `review/${recentLoss.id}` }
    : { icon: 'play', label: 'One serious game with Coach mode', why: 'Play, then review its key moments.', minutes: 20, path: 'play' });
  const out: Task[] = [];
  let used = 0;
  for (const x of t) if (used + x.minutes <= minutes + 2) { out.push(x); used += x.minutes; }
  return out;
}

export function TodayPage() {
  const [data] = useAppData();
  const coach = useCoach(data);
  const [minutes, setMinutes] = useState<string>('20');
  const [allWeak, setAllWeak] = useState(false);
  const [days, setDays] = useState<DailySession[]>([]);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [q, setQ] = useState<QueueStatus | null>(null);
  useEffect(() => { DAILY.all().then(setDays); }, [data]);
  useEffect(() => { const a = subscribeSync(setSync), b = subscribeQueue(setQ); return () => { a(); b(); }; }, []);
  useEffect(() => { if (data) setMinutes(String(data.settings.planMinutes)); }, [!!data]);
  // Plan items you've started today get a tick (kept per day on this device).
  const [done, setDone] = useState<string[]>([]);
  const dayKey = `plan-${todayKey()}`;
  useEffect(() => { try { setDone(JSON.parse(localStorage.getItem(dayKey) ?? '[]')); } catch { /* storage blocked */ } }, [dayKey]);
  const markDone = (p: string) => { const n = [...new Set([...done, p])]; setDone(n); try { localStorage.setItem(dayKey, JSON.stringify(n)); } catch { /* storage blocked */ } };
  const [tipClosed, setTipClosed] = useState(() => { try { return localStorage.getItem('cm-ios-tip') === '1'; } catch { return false; } });
  const [lastBackup, setLastBackup] = useState<number | null | undefined>(undefined);
  useEffect(() => { kv.get<number>('lastBackup').then((x) => setLastBackup(x ?? null)); }, []);
  const next = useMemo(() => (data && coach ? buildPath({ done: data.lessons, weaknesses: data.profile.top.map((w) => w.key), themes: weakThemes(coach.skills, data.attempts, 3), rating: data.strength.rating }).find((x) => x.state === 'next') : undefined), [data, coach]);
  const plan = useMemo(() => (data && coach ? buildPlan(data, coach, Number(minutes), next) : []), [data, coach, minutes, next]);
  if (!data || !coach) return <div className="p-8 flex items-center gap-2 text-ink-300"><Spinner /> Getting your coach ready…</div>;
  const A = coach.skills.anchor.rating;
  const target = data.settings.targetRating;
  const st = activityStreak(data.attempts.map((a) => a.date), days);
  const trainedToday = data.attempts.some((a) => todayKey(new Date(a.date)) === todayKey());
  const today = days.find((x) => x.date === todayKey());
  const name = data.settings.playerName && data.settings.playerName !== 'You' ? data.settings.playerName : data.settings.chesscomUser || '';
  const r = coach.recap;
  const hasGames = data.games.some((g) => g.analysis);
  const backupDue = lastBackup !== undefined && data.games.length + data.attempts.length / 10 >= 20 && (!lastBackup || Date.now() - lastBackup > 30 * 86400000);
  const iosTip = /iPhone|iPad/.test(navigator.userAgent) && !(navigator as unknown as { standalone?: boolean }).standalone && !tipClosed;
  const greeting = (() => {
    if (!data.games.length) return 'Welcome! Connect your Chess.com account and I\'ll study every game you play: your weak squares, files, openings, endgames and habits. Then we train exactly those.';
    if (r && r.games.length) {
      const rd = r.ratingFrom && r.ratingTo ? r.ratingTo - r.ratingFrom : null;
      return `Welcome back${name ? ', ' + name : ''}! Since you were last here you played ${r.games.length} game${r.games.length === 1 ? '' : 's'}: ${r.wins} win${r.wins === 1 ? '' : 's'}, ${r.losses} loss${r.losses === 1 ? '' : 'es'}${r.draws ? `, ${r.draws} draw${r.draws === 1 ? '' : 's'}` : ''}${rd ? `, rating ${rd > 0 ? '+' : ''}${rd}` : ''}.${r.avgAccuracy ? ` Accuracy ${r.avgAccuracy.toFixed(0)}%.` : ''} ${coach.weaknesses[0] ? `Today let's work on ${lc(coach.weaknesses[0].title)}.` : ''}`;
    }
    return `Good to see you${name ? ', ' + name : ''}. ${coach.weaknesses[0] ? `What costs you most right now: ${lc(coach.weaknesses[0].title)} (${coach.weaknesses[0].category.toLowerCase()}).` : 'Keep training: the plan below is built from your games.'}`;
  })();
  const levelTxt = `${A} (${coach.skills.anchor.source})`;
  const busy = sync?.running || q?.gameId;
  const lastGame = data.games[data.games.length - 1];
  const ownMistake = data.ownExercises.filter((e) => e.played).sort((x, y) => (data.games.find((g) => g.id === y.gameId)?.date ?? 0) - (data.games.find((g) => g.id === x.gameId)?.date ?? 0))[0];
  const doneN = plan.filter((t) => done.includes(t.path)).length;
  const ratings = (['rapid', 'blitz', 'bullet'] as const).filter((k) => coach.site?.[k]);
  const recent = r && r.games.length ? r.games.slice(-6).reverse() : data.games.slice(-6).reverse();
  return (
    <div className="page fade-in">
      <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="min-w-0 flex-1 basis-80"><CoachSays size={64} mood={r && r.games.length && r.losses > r.wins ? 'thinking' : 'happy'} text={greeting} /></div>
        <div className="flex gap-4">
          <Mini icon="fire" value={st} label={st > 0 && !trainedToday ? 'day streak, train today' : `day${st === 1 ? '' : 's'} in a row`} />
          <Mini icon="puzzle" value={coach.puzzles.rating} label="puzzle rating" />
        </div>
      </div>

      <div className="space-y-3 empty:hidden mb-5">
        {coach.tilt.warning && <Note icon="shield"><b className="text-ink-100">Take a break?</b> {coach.tilt.warning}</Note>}
        {!data.settings.chesscomUser && <ConnectCard />}
        {busy && <Note icon="review"><span className="flex items-center gap-2"><Spinner />{sync?.running ? sync.message : q?.paused ? 'Reviewing pauses while you play.' : `Reviewing your games: ${q?.pending ?? 1} to go${etaText(q?.etaMs) ? `, ${etaText(q?.etaMs)}` : ''}.`}</span></Note>}
        {backupDue && <Note icon="devices"><span className="flex flex-wrap items-center gap-2"><span className="flex-1 basis-60">Your training history lives only on this device. {lastBackup ? `Last backup ${fmtDate(lastBackup)}.` : 'No backup yet.'} <a className="underline" href="#/transfer">Use it on another device</a></span><button className="btn btn-sm" onClick={async () => { download(`chessmind-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportAll(), 'application/json'); await kv.set('lastBackup', Date.now()); setLastBackup(Date.now()); }}>Back up now</button></span></Note>}
        {iosTip && <Note icon="devices" onClose={() => { setTipClosed(true); try { localStorage.setItem('cm-ios-tip', '1'); } catch { /* storage blocked */ } }}><b className="text-ink-100">On iPhone:</b> tap Share, then <b>Add to Home Screen</b>. ChessMind then opens like an app, works offline and keeps your data safe.</Note>}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <BoardTile icon="learn" title="Next lesson" sub={next ? next.lesson.title : 'All lessons done'} fen={next && lessonFen(next.lesson)} theme={data.settings.boardTheme} onClick={() => go(next ? `learn/lesson/${next.lesson.id}` : 'learn')} />
        <BoardTile icon={ownMistake ? 'retry' : 'puzzle'} title={ownMistake ? 'Fix your mistake' : 'Solve puzzles'} sub={ownMistake ? `You played ${sanOf(ownMistake.fen, ownMistake.played!)}` : `Rated ${coach.puzzles.rating}`} fen={ownMistake?.fen ?? 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'} theme={data.settings.boardTheme} onClick={() => go(ownMistake ? 'training/session/mistakes' : 'puzzles/rated')} />
        <BoardTile icon="review" title={lastGame ? 'Game Review' : 'Your games'} sub={lastGame ? `Against ${lastGame.opponent.name}` : 'Sync or import them'} fen={lastGame && finalFen(lastGame)} flip={lastGame?.userColor === 'b'} theme={data.settings.boardTheme} onClick={() => go(lastGame ? `review/${lastGame.id}` : 'games')} />
        <BoardTile icon="nemesis" title="Nemesis bot" sub="It plays your worst lines" fen={coach.holes[0]?.fen ?? START_FEN} flip={coach.holes[0]?.color === 'b'} theme={data.settings.boardTheme} onClick={() => go('play/nemesis')} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-4">
          <Card title="Your plan for today" right={<Segmented value={minutes} onChange={(v) => { setMinutes(v); void saveSettings({ planMinutes: Number(v) }); }} options={[{ value: '10', label: '10 min' }, { value: '20', label: '20 min' }, { value: '45', label: '45 min' }]} />}>
            <div className="mb-2 flex items-center gap-3"><Bar value={doneN} max={plan.length || 1} /><span className="shrink-0 text-xs tabular-nums text-ink-300">{doneN}/{plan.length}</span></div>
            <ol className="-mx-2">{plan.map((t, i) => (
              <li key={i}><button onClick={() => { markDone(t.path); go(t.path); }} className="row">
                <Icon name={done.includes(t.path) ? 'check' : t.icon} size={34} />
                <span className="min-w-0 flex-1"><span className="block font-extrabold">{t.label}</span><span className="line-clamp-2 text-sm text-ink-300">{t.why}</span></span>
                <span className="shrink-0 text-sm tabular-nums text-ink-300">{t.minutes} min</span></button></li>
            ))}</ol>
            <button className="btn mt-2 w-full" onClick={() => go('training/session/daily')}><Icon name={today?.completedAt ? 'check' : 'calendar'} size={20} />Daily challenge{today?.completedAt ? ', done' : ''}</button>
          </Card>

          <Card title={r && r.games.length ? `New games since ${fmtDate(r.since)}` : 'Recent games'} right={<a href="#/games" className="text-sm font-bold text-brass-300">All games</a>}>
            {r && r.games.length > 0 && <div className="mb-2 flex flex-wrap gap-2">
              {r.best && <button className="chip" onClick={() => go(`review/${r.best!.gameId}/${r.best!.ply}`)}><ClassMark k="brilliant" size={18} />{r.best.text}</button>}
              {r.worst && <button className="chip" onClick={() => go(`review/${r.worst!.gameId}/${r.worst!.ply}`)}><ClassMark k="blunder" size={18} />{r.worst.text}</button>}
              {r.bestGame && <button className="chip" onClick={() => go(`review/${r.bestGame!.gameId}`)}><Icon name="trophy" size={18} />Best game: played like {r.bestGame.rating}</button>}
            </div>}
            {recent.length ? <div className="-mx-2">{recent.map((g) => <GameRow key={g.id} g={g} />)}</div> : <p className="text-sm text-ink-300">Nothing here yet. Connect Chess.com, <a className="font-bold text-brass-300" href="#/games">import games</a> or <a className="font-bold text-brass-300" href="#/play">play a bot</a>.</p>}
          </Card>

          <section>
            <div className="mb-2 mt-6 flex items-end justify-between gap-2"><div><h2 className="text-lg font-extrabold">Your weak spots</h2>{data.games.some((g) => !g.analysis) && <p className="text-xs text-ink-300">From {data.games.filter((g) => g.analysis).length} of {data.games.length} games so far</p>}</div><a href="#/progress" className="text-sm font-bold text-brass-300">See everything</a></div>
            {coach.weaknesses.length ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{coach.weaknesses.slice(0, allWeak ? 9 : 4).map((s, i) => <SlotCard key={s.kind + s.title} s={s} rank={i + 1} anchor={A} />)}</div>
              : <p className="text-sm text-ink-300">{hasGames ? 'No clear weak spots yet. A few more reviewed games will show them.' : 'Your weak spots appear here once your games are reviewed.'}</p>}
            {coach.weaknesses.length > 4 && !allWeak && <button className="btn btn-ghost mt-2 w-full" onClick={() => setAllWeak(true)}>Show {Math.min(9, coach.weaknesses.length) - 4} more</button>}
          </section>

          {coach.strengths.length > 0 && <section><h2 className="mb-2 mt-6 text-lg font-extrabold">What you do well</h2><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{coach.strengths.slice(0, 4).map((s) => <SlotCard key={s.kind + s.title} s={s} strength anchor={A} />)}</div></section>}
          {coach.discoveries.length > 0 && <Card title="Discoveries"><ul className="space-y-2.5">{coach.discoveries.map((x) => <li key={x} className="flex gap-2.5 text-sm text-ink-200"><Icon name="bulb" size={22} /><span className="flex-1">{x}</span></li>)}</ul></Card>}
        </div>

        <aside className="min-w-0 space-y-4">
          <Card title="Ratings">
            <div className="-mx-1">
              {ratings.map((k) => <StatRow key={k} icon={k === 'blitz' ? 'bolt' : k} label={k[0].toUpperCase() + k.slice(1)} value={coach.site![k]!} extra={coach.skills.anchor.pool === k && r?.ratingFrom && r.ratingTo ? <Delta v={r.ratingTo - r.ratingFrom} /> : null} />)}
              <StatRow icon="puzzle" label="Puzzles" value={coach.puzzles.rating} extra={coach.site?.puzzles ? <span className="text-xs text-ink-300">Chess.com best {coach.site.puzzles}</span> : null} />
              {coach.shadow.recent !== null && <StatRow icon="mirror" label="2500 Shadow" value={`${coach.shadow.recent.toFixed(0)}%`} extra={<Delta v={coach.shadow.earlier !== null ? coach.shadow.recent - coach.shadow.earlier : null} />} />}
            </div>
            {coach.shadow.recent !== null && <p className="mt-2 text-xs text-ink-300">2500 Shadow is the share of your moves a 2500 player would also play. They manage about {SHADOW_TARGET}%.</p>}
          </Card>
          <Card title={`Road to ${target}`}>
            <p className="text-sm text-ink-200">{coach.forecast.perMonth !== null ? <>You are moving <b className={coach.forecast.perMonth >= 0 ? 'text-good' : 'text-blunder'}>{coach.forecast.perMonth >= 0 ? '+' : ''}{coach.forecast.perMonth} a month</b>.</> : 'A few weeks of synced games will show your trend.'}</p>
            {coach.forecast.milestones.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{coach.forecast.milestones.map((m) => <span key={m.target} className="chip">{m.target}{m.eta ? `: ${m.eta}` : ''}</span>)}</div>}
            {coach.forecast.levers.length > 0 && <><h3 className="mb-1 mt-3 text-sm font-extrabold">What would gain you most</h3>
              {coach.forecast.levers.map((l) => <button key={l.key} className="flex w-full justify-between rounded px-1.5 py-1 text-sm hover:bg-ink-800" onClick={() => go(`progress/skill/${l.key}`)}><span>{l.label}</span><span className="font-bold tabular-nums text-good">+{l.gain}</span></button>)}</>}
          </Card>
          <Card title="Skill ratings" right={<a href="#/progress" className="text-sm font-bold text-brass-300">Details</a>}>
            <div className="-mx-2">{coach.skills.core.filter((s) => s.key !== 'middlegame').map((s) => <SkillBar key={s.key} s={s} anchor={A} target={target} onClick={() => go(`progress/skill/${s.key}`)} />)}</div>
            <p className="mt-1 text-xs text-ink-300">White line: your level, {levelTxt}. Green line: your target.</p>
          </Card>
          {coach.style.mirror && (
            <Card title="Your style" right={<a href="#/progress/style" className="text-sm font-bold text-brass-300">Style Mirror</a>}>
              <div className="font-extrabold">{coach.style.mirror.archetype.name}</div>
              <div className="text-xs text-ink-300">{coach.style.mirror.match}% match. {coach.style.mirror.archetype.tagline}</div>
              <div className="mt-3 space-y-2.5">{coach.style.axes.map((a) => <div key={a.key}><div className="flex justify-between text-xs text-ink-300"><span>{a.left}</span><span>{a.right}</span></div><div className="relative mt-1 h-1.5 rounded-full bg-ink-700"><span className="absolute -top-1 h-3.5 w-3.5 rounded-full bg-brass-400" style={{ left: `calc(${a.value}% - 7px)` }} /></div></div>)}</div>
            </Card>
          )}
          <Card title="Report card" right={<a href="#/film" className="text-sm font-bold text-brass-300">Weekly film</a>}>
            <div className="grid grid-cols-3 gap-1.5 text-center">{coach.skills.core.filter((s) => s.rating !== null && s.key !== 'middlegame').map((s) => <button key={s.key} onClick={() => go(`progress/skill/${s.key}`)} className="rounded bg-ink-900 px-1 py-1.5 hover:bg-ink-800"><span className="block text-lg font-extrabold">{grade(s.rating, A)}</span><span className="block truncate text-xs text-ink-300">{s.label}</span></button>)}</div>
            <button className="btn btn-sm mt-3 w-full" onClick={() => go('exam')}><Icon name="trophy" size={18} />Monthly exam</button>
          </Card>
        </aside>
      </div>
    </div>
  );
}

const finalFen = (g: GameRecord) => { try { const c = new Chess(g.startFen ?? START_FEN); for (const m of g.moves) tryMove(c, m); return c.fen(); } catch { return START_FEN; } };
/** A position that stands for a lesson. */
function lessonFen(l: LessonRef): string {
  if (l.kind === 'endgame') return THEORY_ENDGAMES.find((e) => `e-${e.id}` === l.id)?.fen ?? START_FEN;
  if (l.kind === 'tactic') return BANK.find((e) => e.theme === l.practise[0])?.fen ?? START_FEN;
  const s = PRINCIPLE_BY_ID.get(l.id)?.steps.find((x) => x.fen || x.moves);
  if (s?.fen) return s.fen;
  const c = new Chess(); for (const m of s?.moves?.split(' ') ?? []) c.move(m); return c.fen();
}
/** The big buttons at the top: a position from your own chess and what to do with it. */
function BoardTile({ icon, title, sub, fen, flip, theme, onClick }: { icon: IconName; title: string; sub: string; fen?: string; flip?: boolean; theme: string; onClick: () => void }) {
  const side = flip ?? fen?.split(' ')[1] === 'b';
  return (
    <button onClick={onClick} className="card flex flex-col overflow-hidden p-0 text-left">
      <MiniBoard fen={fen ?? START_FEN} orientation={side ? 'black' : 'white'} theme={theme} coords={false} />
      <span className="flex items-center gap-2.5 p-3"><Icon name={icon} size={30} /><span className="min-w-0 flex-1"><span className="block font-extrabold leading-tight">{title}</span><span className="block truncate text-xs text-ink-300">{sub}</span></span></span>
    </button>
  );
}
const Mini = ({ icon, value, label }: { icon: IconName; value: number; label: string }) => <span className="flex items-center gap-2"><Icon name={icon} size={32} /><span><span className="block text-xl font-extrabold leading-none tabular-nums">{value}</span><span className="text-xs text-ink-300">{label}</span></span></span>;
const StatRow = ({ icon, label, value, extra }: { icon: IconName; label: string; value: number | string; extra?: ReactNode }) => <div className="flex items-center gap-2.5 px-1 py-1.5"><Icon name={icon} size={24} /><span className="flex-1 font-bold">{label}</span>{extra}<span className="text-lg font-extrabold tabular-nums">{value}</span></div>;
function Note({ icon, children, onClose }: { icon: IconName; children: ReactNode; onClose?: () => void }) {
  return <div className="card flex items-center gap-3 p-3.5 text-sm text-ink-200"><Icon name={icon} size={28} /><div className="min-w-0 flex-1">{children}</div>{onClose && <button className="btn btn-sm" onClick={onClose}>Got it</button>}</div>;
}

function ConnectCard() {
  const [u, setU] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  return (
    <Card title="Connect Chess.com">
      <p className="text-sm text-ink-300">Your username is all I need, no password. Every time you open ChessMind, the games you have played since are pulled in and reviewed.</p>
      <form className="mt-3 flex gap-2" onSubmit={async (e) => {
        e.preventDefault(); if (!u.trim()) return; setBusy(true); setMsg('');
        await saveSettings({ chesscomUser: u.trim(), autoSync: true });
        const added = await syncChessCom(u.trim());
        setBusy(false);
        setMsg(added.length ? `Imported ${added.length} games. Your weak spots fill in as each one is reviewed.` : 'Connected. No games found yet, or Chess.com could not be reached: check the username in Settings.');
      }}>
        <input className="input" placeholder="Chess.com username" value={u} onChange={(e) => setU(e.target.value)} autoCapitalize="none" autoCorrect="off" />
        <button className="btn btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Connect'}</button>
      </form>
      {msg && <p className="mt-2 text-sm text-ink-200">{msg}</p>}
      <p className="mt-2 text-xs text-ink-300">No Chess.com? You can also <a className="underline" href="#/games">import PGN or Lichess games</a> or <a className="underline" href="#/play">play the bots</a>.</p>
    </Card>
  );
}
