// TODAY: everything you need to decide what to do, on one screen. What
// happened since you were last here, a plan that fits your time, your weak
// spots by kind (skill, situation, square, file, opening line, endgame type,
// tactic, habit), what you're good at, discoveries, ratings and the road to
// your target.
import { useEffect, useMemo, useState } from 'react';
import { Card, Spinner, Segmented, ResultBadge, fmtDate } from '../ui/common';
import { useAppData, type AppData } from '../services/data';
import { useCoach, type CoachState } from '../services/coach';
import { CoachSays } from '../ui/Coach';
import { SlotCard, SkillBar, RatingPill, Delta, Tile } from '../ui/coachUi';
import { go } from '../services/router';
import { saveSettings } from '../store/settings';
import { syncChessCom, subscribeSync, type SyncStatus } from '../sync/session';
import { daily as DAILY, kv, exportAll, type DailySession } from '../store/db';
import { download } from '../services/importer';
import { todayKey, activityStreak } from '../training/daily';
import { principlesFor } from '../data/principles';
import { gameRating } from '../analysis/ratingModel';
import { shadowAgreement, SHADOW_TARGET, grade } from '../analysis/insights';
import { scoreFor } from '../analysis/strength';
import { subscribeQueue, etaText, type QueueStatus } from '../services/analysisQueue';

interface Task { label: string; why: string; minutes: number; path: string; icon: string }

/** Lower-case a title for a sentence, but keep chess notation (Nf3, O-O) as it is. */
const lc = (x: string) => (/[KQRBN][a-h1-8x]|O-O|\d\./.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1));

function buildPlan(d: AppData, c: CoachState, minutes: number): Task[] {
  const t: Task[] = [];
  const recentLoss = c.recap?.games.filter((g) => g.analysis && scoreFor(g) === 0).pop() ?? d.games.filter((g) => g.analysis && scoreFor(g) === 0 && Date.now() - g.date < 3 * 86400000).pop();
  if (recentLoss) t.push({ icon: '🔁', label: `Learn from your loss vs ${recentLoss.opponent.name}`, why: 'Retry the moves that decided it, while you still remember the game.', minutes: 5, path: `review/${recentLoss.id}/learn` });
  const w = c.weaknesses[0];
  if (w) t.push({ icon: '🎯', label: `Weak spot #1: ${w.title}`, why: `${w.category} · ${w.action.label}`, minutes: 7, path: w.action.path });
  const due = d.exercises.filter((e) => { const k = d.cards.get(e.id); return k && k.due <= Date.now(); }).length;
  if (due) t.push({ icon: '🧠', label: `${Math.min(due, 10)} positions due for review`, why: 'Spaced repetition: they come back right before you would forget them.', minutes: 4, path: 'training/session/review' });
  t.push({ icon: '🧩', label: 'Rated puzzles', why: `Puzzle rating ${c.puzzles.rating}${c.puzzles.games ? '' : ' (provisional)'}: tactics are the fastest rating gain below 2200.`, minutes: minutes >= 20 ? 8 : 5, path: 'puzzles/rated' });
  const drills = ['vision', 'imagination', 'calculation'].map((k) => c.skills.core.find((s) => s.key === k)!).sort((a, b) => (a.rating ?? 0) - (b.rating ?? 0));
  const dr = drills[0];
  t.push({ icon: dr.key === 'vision' ? '👁️' : dr.key === 'imagination' ? '✨' : '🧮', label: `${dr.label} drill`, why: dr.rating === null ? `No ${dr.label.toLowerCase()} rating yet: let's measure it.` : `Your ${dr.label.toLowerCase()} is ${dr.rating}.`, minutes: 3, path: dr.key === 'calculation' ? 'train/visualize' : `train/${dr.key}` });
  if (c.language.level <= 3) t.push({ icon: '🔤', label: 'Chess language: 2 minutes', why: c.language.text, minutes: 2, path: 'train/language' });
  if (minutes >= 20 && c.weaknesses[1]) t.push({ icon: '🎯', label: `Weak spot #2: ${c.weaknesses[1].title}`, why: `${c.weaknesses[1].category} · ${c.weaknesses[1].action.label}`, minutes: 6, path: c.weaknesses[1].action.path });
  const lesson = principlesFor(c.weaknesses.slice(0, 3).map((x) => x.kind === 'habit' ? 'no_blunder_check' : x.kind === 'endgame' ? 'king_activity' : x.kind === 'opening' ? 'opening_unfamiliar' : 'missed_tactic')).find((p) => !d.lessons[p.id]);
  if (minutes >= 45 && lesson) t.push({ icon: '📘', label: `Lesson: ${lesson.title}`, why: 'Picked for your weak spots.', minutes: 10, path: `learn/lesson/${lesson.id}` });
  // On a losing streak, the coach swaps the game for a calm review (tilt guard).
  if (minutes >= 45) t.push(c.tilt.warning && recentLoss ? { icon: '🧘', label: 'Instead of another game: deep-dive your last loss', why: 'Tilt guard: games after a losing streak go worse for you.', minutes: 15, path: `review/${recentLoss.id}` }
    : { icon: '♟️', label: 'One serious game with Coach mode', why: 'Play, then review its key moments.', minutes: 20, path: 'play' });
  const out: Task[] = [];
  let used = 0;
  for (const x of t) if (used + x.minutes <= minutes + 2) { out.push(x); used += x.minutes; }
  return out;
}

export function TodayPage() {
  const [data] = useAppData();
  const coach = useCoach(data);
  const [minutes, setMinutes] = useState<string>('20');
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
  const plan = useMemo(() => (data && coach ? buildPlan(data, coach, Number(minutes)) : []), [data, coach, minutes]);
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
    return `Good to see you${name ? ', ' + name : ''}. ${coach.weaknesses[0] ? `Your biggest lever right now: ${lc(coach.weaknesses[0].title)} (${coach.weaknesses[0].category.toLowerCase()}).` : 'Keep training: the plan below is built from your games.'}`;
  })();
  const levelTxt = `${A} (${coach.skills.anchor.source})`;
  return (
    <div className="mx-auto w-full max-w-[1320px] px-3 sm:px-6 lg:px-8 py-4 sm:py-7 fade-in">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5 min-w-0">
          <CoachSays size={64} mood={r && r.games.length && r.losses > r.wins ? 'thinking' : 'happy'} text={greeting} />
          {coach.tilt.warning && <div className="rounded-xl border border-mistake/50 bg-mistake/10 p-3 text-sm text-ink-100">⚠️ <b>Tilt guard:</b> {coach.tilt.warning}</div>}
          {!data.settings.chesscomUser && <ConnectCard />}
          {backupDue && <div className="rounded-xl border border-ink-700 bg-ink-900/60 p-3 text-xs text-ink-300 flex flex-wrap items-center gap-2">💾 <span className="flex-1">Your training history lives only on this device. {lastBackup ? `Last backup ${fmtDate(lastBackup)}.` : 'No backup yet.'} A backup takes one tap. <a className="underline" href="#/transfer">Use it on another device</a>.</span><button className="btn btn-sm" onClick={async () => { download(`chessmind-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportAll(), 'application/json'); await kv.set('lastBackup', Date.now()); setLastBackup(Date.now()); }}>Back up now</button></div>}
          {iosTip && <div className="rounded-xl border border-ink-700 bg-ink-900/60 p-3 text-xs text-ink-300">📱 <b className="text-ink-100">On iPhone:</b> tap Share → <b>Add to Home Screen</b>. ChessMind then opens like an app, works offline and keeps your data safe. <button className="ml-1 underline text-ink-400" onClick={() => { setTipClosed(true); try { localStorage.setItem('cm-ios-tip', '1'); } catch { /* storage blocked */ } }}>Got it</button></div>}
          {(sync?.running || q?.gameId) && <div className="card p-3 text-sm flex items-center gap-2"><Spinner />{sync?.running ? sync.message : q?.paused ? 'Analysis paused while you play.' : `Analysing your games: ${q?.pending ?? 1} to go${etaText(q?.etaMs) ? `, ${etaText(q?.etaMs)}` : ''}. Your weak spots update as each one finishes.`}</div>}

          {r && r.games.length > 0 && (
            <Card title="Since you were last here" right={<span className="text-xs text-ink-400">{fmtDate(r.since)}</span>}>
              <div className="flex flex-wrap gap-2">
                {r.best && <button className="chip !py-1 hover:border-brilliant" onClick={() => go(`review/${r.best!.gameId}/${r.best!.ply}`)}><span className="text-brilliant">!!</span>{r.best.text}</button>}
                {r.worst && <button className="chip !py-1 hover:border-blunder" onClick={() => go(`review/${r.worst!.gameId}/${r.worst!.ply}`)}><span className="text-blunder">??</span>{r.worst.text}</button>}
                {r.bestGame && <button className="chip !py-1" onClick={() => go(`review/${r.bestGame!.gameId}`)}>Best game: played like {r.bestGame.rating}</button>}
              </div>
              <div className="mt-3 divide-y divide-ink-800">
                {r.games.slice(-6).reverse().map((g) => <GameRow key={g.id} g={g} />)}
              </div>
            </Card>
          )}

          <Card className="card-hi" title="Your plan for today" right={<Segmented value={minutes} onChange={(v) => { setMinutes(v); void saveSettings({ planMinutes: Number(v) }); }} options={[{ value: '10', label: '10 min' }, { value: '20', label: '20 min' }, { value: '45', label: '45 min' }]} />}>
            <ol className="space-y-2">
              {plan.map((t, i) => (
                <li key={i}>
                  <button onClick={() => { markDone(t.path); go(t.path); }} className={`w-full flex items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-ink-800 ring-1 hover:ring-brass-600 ${done.includes(t.path) ? 'bg-good/5 ring-good/30' : 'bg-ink-900/70 ring-ink-700'}`}>
                    <span className="text-xl w-7 text-center">{done.includes(t.path) ? '✅' : t.icon}</span>
                    <span className="min-w-0 flex-1"><span className="block font-semibold text-sm text-ink-100">{t.label}</span><span className="block text-xs text-ink-400 truncate">{t.why}</span></span>
                    <span className="text-xs text-ink-400 tabular-nums">{t.minutes}′</span>
                    <span className="text-brass-300">›</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-400">
              <span className="text-ink-300">{plan.filter((t) => done.includes(t.path)).length}/{plan.length} started today ·</span>
              <button className="btn btn-sm" onClick={() => go('training/session/daily')}>Daily challenge {today?.completedAt ? '✓' : ''}</button>
              <span>🔥 Streak: <b className="text-brass-300">{st} day{st === 1 ? '' : 's'}</b>{st > 0 && !trainedToday ? ' · train today to keep it' : ''}</span>
            </div>
          </Card>

          <section>
            <div className="mb-2 flex items-end justify-between gap-2">
              <h2 className="h-display text-xl">Your weak spots</h2>
              <span className="flex items-center gap-3">{data.games.some((g) => !g.analysis) && <span className="text-[11px] text-ink-500">from {data.games.filter((g) => g.analysis).length} of {data.games.length} games so far</span>}<a href="#/progress" className="text-xs text-brass-300">everything →</a></span>
            </div>
            {coach.weaknesses.length ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {coach.weaknesses.slice(0, 9).map((s, i) => <SlotCard key={s.kind + s.title} s={s} rank={i + 1} anchor={A} />)}
              </div>
            ) : <p className="text-sm text-ink-400">{hasGames ? 'No clear weak spots yet: a few more analysed games will sharpen the picture.' : 'Your weak spots appear here once your games are analysed.'}</p>}
          </section>

          {(coach.strengths.length > 0 || coach.discoveries.length > 0) && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <section>
                <h2 className="h-display text-xl mb-2">You can do this</h2>
                <div className="grid gap-3">{coach.strengths.slice(0, 4).map((s) => <SlotCard key={s.kind + s.title} s={s} strength anchor={A} />)}</div>
                {!coach.strengths.length && <p className="text-sm text-ink-400">Strengths show up as the data grows.</p>}
              </section>
              <section>
                <h2 className="h-display text-xl mb-2">Discoveries</h2>
                <ul className="space-y-2">{coach.discoveries.map((x) => <li key={x} className="rounded-xl bg-ink-900/60 ring-1 ring-ink-700 px-3 py-2.5 text-sm text-ink-200">💡 {x}</li>)}</ul>
              </section>
            </div>
          )}

          <section>
            <h2 className="h-display text-xl mb-2">Jump in</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Tile icon="🧩" title="Puzzles" sub="Rated, Rush, Pressure cooker" value={coach.puzzles.rating} onClick={() => go('puzzles')} />
              <Tile icon="✨" title="Imagination" sub="Brilliant hunt, candidate storm…" value={coach.skills.core.find((s) => s.key === 'imagination')?.rating ?? '—'} onClick={() => go('train/imagination')} />
              <Tile icon="🔤" title="Chess language" sub={`Level ${coach.language.level}: ${coach.language.label}`} onClick={() => go('train/language')} />
              <Tile icon="🗺️" title="Board map" sub="Your squares, files and wings" onClick={() => go('progress/map')} />
            </div>
          </section>
        </div>

        <aside className="space-y-5 min-w-0">
          <Card title="Ratings">
            <div className="grid grid-cols-3 gap-2 text-center">
              {(['rapid', 'blitz', 'bullet'] as const).map((k) => (
                <div key={k} className={`rounded-lg p-2 ${coach.skills.anchor.pool === k ? 'bg-brass-500/10 ring-1 ring-brass-600/50' : 'bg-ink-900'}`}>
                  <div className="label !text-[10px]">{k}</div>
                  <div className="text-lg font-semibold tabular-nums">{coach.site?.[k] ?? '—'} {coach.skills.anchor.pool === k && r?.ratingFrom && r.ratingTo ? <Delta v={r.ratingTo - r.ratingFrom} /> : null}</div>
                </div>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-ink-900 p-2"><div className="label !text-[10px]">Puzzles here</div><div className="text-lg font-semibold tabular-nums">{coach.puzzles.rating}<span className="text-[10px] text-ink-500"> ±{coach.puzzles.rd}</span></div>{coach.site?.puzzles ? <div className="text-[10px] text-ink-500">Chess.com best {coach.site.puzzles}</div> : null}</div>
              <div className="rounded-lg bg-ink-900 p-2"><div className="label !text-[10px]">2500 Shadow</div><div className="text-lg font-semibold tabular-nums">{coach.shadow.recent !== null ? `${coach.shadow.recent.toFixed(0)}%` : '—'}<Delta v={coach.shadow.recent !== null && coach.shadow.earlier !== null ? coach.shadow.recent - coach.shadow.earlier : null} /></div></div>
            </div>
            <p className="mt-2 text-[11px] text-ink-500">Skill ratings are anchored to {levelTxt}. 2500 Shadow: share of your moves a 2500 would also play (they manage about {SHADOW_TARGET}%).</p>
          </Card>
          <Card title="Skill ratings" right={<a href="#/progress" className="text-xs text-brass-300">details →</a>}>
            <div className="-mx-2">{coach.skills.core.filter((s) => s.key !== 'middlegame').map((s) => <SkillBar key={s.key} s={s} anchor={A} target={target} onClick={() => go(`progress/skill/${s.key}`)} />)}</div>
            <p className="mt-1 text-[11px] text-ink-500">White line: your level. Gold line: your target ({target}).</p>
          </Card>
          <Card title={`Road to ${target}`}>
            <div className="text-sm text-ink-200">{coach.forecast.perMonth !== null ? <>Trend: <b className={coach.forecast.perMonth >= 0 ? 'text-good' : 'text-blunder'}>{coach.forecast.perMonth >= 0 ? '+' : ''}{coach.forecast.perMonth}/month</b></> : 'A few weeks of synced games will give a trend.'}</div>
            <div className="mt-2 flex flex-wrap gap-1.5">{coach.forecast.milestones.map((m) => <span key={m.target} className="chip">{m.target}: {m.eta ?? '—'}</span>)}</div>
            {coach.forecast.levers.length > 0 && <div className="mt-3"><div className="label mb-1">Biggest levers</div>
              <ul className="space-y-1">{coach.forecast.levers.map((l) => <li key={l.key} className="flex justify-between text-sm"><button className="hover:text-brass-300" onClick={() => go(`progress/skill/${l.key}`)}>{l.label}</button><span className="text-good tabular-nums">+{l.gain}</span></li>)}</ul></div>}
          </Card>
          {coach.style.mirror && (
            <Card title="Your style" right={<a href="#/progress/style" className="text-xs text-brass-300">mirror →</a>}>
              <div className="font-semibold">{coach.style.mirror.archetype.name}</div>
              <div className="text-xs text-ink-400">{coach.style.mirror.match}% match · {coach.style.mirror.archetype.tagline}</div>
              <div className="mt-3 space-y-2">{coach.style.axes.map((a) => (
                <div key={a.key}><div className="flex justify-between text-[11px] text-ink-400"><span>{a.left}</span><span>{a.right}</span></div>
                  <div className="relative h-1.5 rounded-full bg-ink-700"><span className="absolute -top-1 h-3.5 w-3.5 rounded-full bg-brass-400 ring-2 ring-ink-900" style={{ left: `calc(${a.value}% - 7px)` }} /></div></div>
              ))}</div>
            </Card>
          )}
          <Card title="Report card" right={<a href="#/film" className="text-xs text-brass-300">weekly film →</a>}>
            <div className="grid grid-cols-3 gap-1.5 text-center">
              {coach.skills.core.filter((s) => s.rating !== null && s.key !== 'middlegame').map((s) => (
                <button key={s.key} onClick={() => go(`progress/skill/${s.key}`)} className="rounded-lg bg-ink-900 px-1 py-1.5 hover:bg-ink-800"><div className="text-lg font-bold text-brass-300">{grade(s.rating, A)}</div><div className="text-[10px] text-ink-400 truncate">{s.label}</div></button>
              ))}
            </div>
            <button className="btn btn-sm mt-3 w-full" onClick={() => go('exam')}>Monthly benchmark exam</button>
          </Card>
          {!r?.games.length && data.games.length > 0 && (
            <Card title="Recent games" right={<a href="#/games" className="text-xs text-brass-300">all →</a>}>
              <div className="divide-y divide-ink-800">{data.games.slice(-6).reverse().map((g) => <GameRow key={g.id} g={g} />)}</div>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

function GameRow({ g }: { g: AppData['games'][number] }) {
  const a = g.analysis;
  const acc = a?.accuracy[g.userColor];
  const moves = a?.moves.filter((m) => m.color === g.userColor).length ?? 0;
  const sh = shadowAgreement(g);
  return (
    <button onClick={() => go(`review/${g.id}`)} className="w-full flex items-center gap-3 py-2 text-left hover:bg-ink-800/50 px-1 rounded">
      <ResultBadge result={g.result} color={g.userColor} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">vs {g.opponent.name}{g.opponent.elo ? <span className="text-ink-500"> ({g.opponent.elo})</span> : null}</span>
        <span className="block truncate text-[11px] text-ink-400">{g.opening?.name ?? 'Unknown opening'}{g.timeClass ? ` · ${g.timeClass}` : ''}</span>
      </span>
      <span className="text-right text-xs tabular-nums">
        {acc !== undefined ? <><span className="block font-semibold text-ink-100">{acc.toFixed(0)}%</span><span className="block text-ink-500" title="Estimated game rating · 2500 Shadow (share of your moves a 2500 player would also play)">≈{gameRating(acc, moves, g.userElo)}{sh !== null ? ` · ${sh}% ☽` : ''}</span></> : <Spinner />}
      </span>
    </button>
  );
}

function ConnectCard() {
  const [u, setU] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  return (
    <Card className="card-hi !border-brass-600/60" title="Connect Chess.com">
      <p className="text-sm text-ink-300">Your username is all I need: games are read from Chess.com's free public API. Every time you open ChessMind, the games you played since your last visit are pulled in and analysed.</p>
      <form className="mt-3 flex gap-2" onSubmit={async (e) => {
        e.preventDefault(); if (!u.trim()) return; setBusy(true); setMsg('');
        await saveSettings({ chesscomUser: u.trim(), autoSync: true });
        const added = await syncChessCom(u.trim());
        setBusy(false);
        setMsg(added.length ? `Imported ${added.length} games. Analysis is running: your weak spots fill in as each game finishes.` : 'Connected. No games found yet, or Chess.com could not be reached: check the username in Settings.');
      }}>
        <input className="input" placeholder="Chess.com username" value={u} onChange={(e) => setU(e.target.value)} autoCapitalize="none" autoCorrect="off" />
        <button className="btn btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Connect'}</button>
      </form>
      {msg && <p className="mt-2 text-sm text-ink-200">{msg}</p>}
      <p className="mt-2 text-xs text-ink-500">No Chess.com? You can also <a className="underline" href="#/games">import PGN or Lichess games</a> or <a className="underline" href="#/play">play the bots</a>.</p>
    </Card>
  );
}
export { RatingPill };
