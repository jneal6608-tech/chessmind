// PROGRESS: everything the coach knows about you. Skill ratings (and the
// specific openings, lines, endgame types and tactics inside them), the Board
// Map (wings, files, ranks, squares, attack vs defence), your style and Style
// Mirror, Mistake DNA, calculation horizon, tilt, the 2500 Shadow and the
// long-term charts.
import { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { Page, Card, Spinner, Segmented, Tabs, Empty, fmtDate } from '../ui/common';
import { useAppData } from '../services/data';
import { useCoach, type CoachState } from '../services/coach';
import { SkillBar, RatingPill, Delta } from '../ui/coachUi';
import { MiniBoard } from '../ui/MiniBoard';
import { Icon } from '../ui/Icon';
import { ClassMark } from '../ui/ClassMark';
import { Explained } from '../ui/Explained';
import { go } from '../services/router';
import { heat, WINGS, type RegionStat } from '../analysis/boardmap';
import { ARCHETYPES } from '../analysis/style';
import { SHADOW_TARGET, grade } from '../analysis/insights';
import type { SkillRating } from '../analysis/skills';
import type { MoveClass } from '../analysis/types';
import { Stats } from './Stats';

const TABS = [
  { value: 'skills', label: 'Skills', icon: 'stats' }, { value: 'map', label: 'Board map', icon: 'map' }, { value: 'style', label: 'Style', icon: 'mirror' },
  { value: 'dna', label: 'Mistake DNA', icon: 'dna' }, { value: 'insights', label: 'Insights', icon: 'bulb' }, { value: 'stats', label: 'Charts', icon: 'chart' },
] as const;
type Tab = (typeof TABS)[number]['value'];

export function ProgressPage({ route }: { route: string[] }) {
  const [data] = useAppData();
  const coach = useCoach(data);
  const tab = (route[0] === 'skill' ? 'skills' : TABS.some((t) => t.value === route[0]) ? route[0] : 'skills') as Tab;
  if (!data || !coach) return <Page title="Stats" icon="stats"><Spinner /></Page>;
  const A = coach.skills.anchor.rating;
  return (
    <Page title="Stats" icon="stats" subtitle={<>Your level is <b className="text-ink-100">{A}</b> ({coach.skills.anchor.source}) and your target is <b className="text-ink-100">{data.settings.targetRating}</b>. Built from {data.games.filter((g) => g.analysis).length} reviewed games and {data.attempts.length} training answers.</>}>
      <Tabs tabs={TABS} tab={tab} onTab={(v) => go(`progress/${v}`)} />
      {tab === 'stats' && <Stats data={data} />}
      {tab === 'skills' && <Skills c={coach} focus={route[0] === 'skill' ? route[1] : undefined} target={data.settings.targetRating} />}
      {tab === 'map' && <BoardMapView c={coach} theme={data.settings.boardTheme} />}
      {tab === 'style' && <StyleView c={coach} />}
      {tab === 'dna' && <DnaView c={coach} />}
      {tab === 'insights' && <InsightsView c={coach} />}
    </Page>
  );
}

function SkillList({ title, list, anchor, empty }: { title: string; list: SkillRating[]; anchor: number; empty: string }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card title={title}>
      {!list.length ? <p className="text-sm text-ink-300">{empty}</p> : (
        <div className="divide-y divide-ink-800">
          {list.map((s) => (
            <div key={s.key} className="py-2">
              <button className="w-full flex items-center justify-between gap-2 text-left" onClick={() => setOpen(open === s.key ? null : s.key)}>
                <span className="min-w-0"><span className="block text-sm font-medium truncate">{s.label}{s.color ? <span className="text-ink-300 text-xs"> as {s.color === 'w' ? 'White' : 'Black'}</span> : null}</span><span className="block text-xs text-ink-300">{s.samples} {s.sampleUnit}{s.accuracy ? `, ${s.accuracy.toFixed(0)}% accuracy` : ''}</span></span>
                <span className="flex items-center gap-2"><Delta v={s.trend} /><RatingPill value={s.rating} anchor={anchor} small /><span className="text-xs font-bold text-brass-300 w-6 text-right">{grade(s.rating, anchor)}</span></span>
              </button>
              {open === s.key && <Detail s={s} />}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
function Detail({ s }: { s: SkillRating }) {
  return (
    <div className="mt-2 rounded-lg bg-ink-900 p-3 text-sm fade-in">
      <p className="text-ink-200"><Explained text={s.detail} /></p>
      {s.evidence.length > 0 && <><div className="label mt-2 mb-1">From your games</div><ul className="space-y-1">{s.evidence.map((e) => <li key={e.gameId + e.ply}><button className="flex w-full gap-2 text-left text-sm text-ink-200 hover:text-brass-300" onClick={() => go(`review/${e.gameId}/${e.ply}`)}><ClassMark k={e.cls as MoveClass} size={18} /><span className="flex-1"><Explained text={e.note} /></span></button></li>)}</ul></>}
      {s.train && <button className="btn btn-primary btn-sm mt-3" onClick={() => go(s.train!.path)}>{s.train.label}</button>}
    </div>
  );
}

function Skills({ c, focus, target }: { c: CoachState; focus?: string; target: number }) {
  const A = c.skills.anchor.rating;
  const f = focus ? c.skills.core.find((s) => s.key === focus) : undefined;
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card title="Core skills" className="lg:row-span-2">
        <div className="-mx-2">{c.skills.core.map((s) => <SkillBar key={s.key} s={s} anchor={A} target={target} onClick={() => go(`progress/skill/${s.key}`)} />)}</div>
        {f && <div className="mt-3"><div className="font-semibold">{f.label} <RatingPill value={f.rating} anchor={A} small /></div><Detail s={f} /></div>}
        <p className="mt-3 text-xs text-ink-300">Each rating compares your moves in that kind of position with your overall level, and adds your puzzles and drills on the same theme. With few positions the rating stays close to your level and the ± is wider.</p>
      </Card>
      <SkillList title="Opening lines" list={c.skills.lines.slice(0, 20)} anchor={A} empty="Your opening lines appear after a few reviewed games." />
      <SkillList title="Openings (families)" list={c.skills.openings.slice(0, 14)} anchor={A} empty="–" />
      <SkillList title="Endgame types" list={c.skills.endgames} anchor={A} empty="No endgames in your reviewed games yet." />
      <SkillList title="Tactical patterns" list={c.skills.motifs} anchor={A} empty="Tactics you found and missed in your games appear here." />
    </div>
  );
}

const METRICS = [{ value: 'rating', label: 'Rating' }, { value: 'errors', label: 'Errors' }, { value: 'moves', label: 'How often' }] as const;
function BoardMapView({ c, theme }: { c: CoachState; theme: string }) {
  const [metric, setMetric] = useState<'rating' | 'errors' | 'moves'>('rating');
  const [sel, setSel] = useState<string | null>(null);
  const m = c.map, A = c.skills.anchor.rating;
  const maxErr = Math.max(1, ...Object.values(m.squares).map((s) => s.errors));
  const maxMoves = Math.max(1, ...Object.values(m.squares).map((s) => s.moves));
  const overlay: Record<string, string> = {}, labels: Record<string, string> = {};
  for (const [sq, s] of Object.entries(m.squares)) {
    if (metric === 'rating') { overlay[sq] = heat(s.rating, A); if (s.rating) labels[sq] = String(s.rating); }
    else if (metric === 'errors') { if (s.errors) { overlay[sq] = `rgba(224,90,79,${0.15 + (s.errors / maxErr) * 0.7})`; labels[sq] = String(s.errors); } }
    else { overlay[sq] = `rgba(91,155,213,${0.08 + (s.moves / maxMoves) * 0.7})`; labels[sq] = String(s.moves); }
  }
  if (sel) overlay[sel] = 'rgba(108,150,230,.75)';
  const s = sel ? m.squares[sel] : undefined;
  const row = (r: RegionStat) => (
    <div key={r.key} className="flex items-center justify-between gap-2 py-1.5">
      <span className="min-w-0"><span className="block text-sm">{r.label}</span><span className="block text-xs text-ink-300">{r.moves} moves, {r.errors} errors</span></span>
      <span className="flex items-center gap-2"><RatingPill value={r.rating} anchor={A} small />{r.errorPlies.length > 0 && <button className="btn btn-sm" onClick={() => go(`training/session/region/${r.key}`)}>Train</button>}</span>
    </div>
  );
  if (!m.overall.accuracy) return <Empty>The Board Map fills in once your games are analysed.</Empty>;
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        {m.headlines.length > 0 && <Card><ul className="space-y-1.5">{m.headlines.map((h) => <li key={h} className="flex gap-2.5 text-sm"><Icon name="bulb" size={20} /><span className="flex-1">{h}</span></li>)}</ul></Card>}
        <Card title="Square by square" right={<Segmented value={metric} onChange={setMetric} options={METRICS.map((x) => ({ value: x.value, label: x.label }))} />}>
          <div className="mx-auto max-w-[560px]"><MiniBoard theme={theme} overlay={overlay} labels={labels} onSquare={(q) => setSel(q)} /></div>
          <p className="mt-2 text-xs text-ink-300">Each move of yours counts on the squares that mattered: where you moved, where the best move went, the threat and the tactic. Green = you play better than your level there, red = worse. Tap a square.</p>
        </Card>
        {s && <Card title={`The ${sel} square`}><p className="text-sm">{s.moves} moves, {s.errors} serious errors, rating <RatingPill value={s.rating} anchor={A} small /></p><p className="mt-1 text-xs text-ink-300"><Explained text={s.note} /></p>{s.errorPlies.length > 0 && <button className="btn btn-primary btn-sm mt-2" onClick={() => go(`training/session/region/${s.key}`)}>Train {sel} positions</button>}</Card>}
      </div>
      <div className="space-y-4">
        <Card title="Sides of the board"><div className="divide-y divide-ink-800">{m.wings.map(row)}</div></Card>
        <Card title="Attack and defence by side">
          <div className="grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-1.5 text-sm items-center">
            <span /><span className="label text-center">Attacking</span><span className="label text-center">Defending</span>
            {(['all', ...WINGS] as const).map((w) => (
              <div key={w} className="contents"><span className="capitalize text-ink-300">{w === 'all' ? 'Overall' : w}</span>
                <button className="text-center" onClick={() => m.attack[w].errorPlies.length && go(`training/session/region/${m.attack[w].key}`)}><RatingPill value={m.attack[w].rating} anchor={A} small /><span className="block text-xs text-ink-300">{m.attack[w].moves} moves</span></button>
                <button className="text-center" onClick={() => m.defence[w].errorPlies.length && go(`training/session/region/${m.defence[w].key}`)}><RatingPill value={m.defence[w].rating} anchor={A} small /><span className="block text-xs text-ink-300">{m.defence[w].moves} moves</span></button></div>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-300">Attacking = you had the initiative and the fight was near their king or your forcing moves; defending = theirs. Tap a rating to train those positions.</p>
        </Card>
        <Card title="Files"><div className="divide-y divide-ink-800">{m.files.filter((f) => f.moves).map(row)}</div></Card>
        <Card title="Ranks (from your side)"><div className="divide-y divide-ink-800">{m.ranks.filter((f) => f.moves).map(row)}</div></Card>
        {m.presence.length > 0 && <Card title="When a piece sits on a key square">
          <div className="divide-y divide-ink-800">{m.presence.slice(0, 12).map((p) => (
            <div key={p.key} className="flex justify-between py-1.5 text-sm"><span>{p.label} <span className="text-ink-300 text-xs">({p.games} games)</span></span><span className={`tabular-nums ${p.delta <= -0.15 ? 'text-blunder' : p.delta >= 0.15 ? 'text-good' : 'text-ink-200'}`}>{Math.round(p.score * 100)}%</span></div>
          ))}</div>
          <p className="mt-2 text-xs text-ink-300">Your score in games where that piece stood there for at least 3 of your moves.</p>
        </Card>}
      </div>
    </div>
  );
}

function StyleView({ c }: { c: CoachState }) {
  const s = c.style;
  if (!s.games) return <Empty>Your style appears after a few games.</Empty>;
  const top = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} (${v})`).join(', ') || '–';
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card title="How you play">
        <div className="space-y-4">{s.axes.map((a) => (
          <div key={a.key}><div className="flex justify-between text-xs text-ink-300"><span>{a.left}</span><span className="font-semibold text-ink-200">{a.label}</span><span>{a.right}</span></div>
            <div className="relative mt-1 h-2 rounded-full bg-ink-700"><span className="absolute -top-1 h-4 w-4 rounded-full bg-brass-400 ring-2 ring-ink-900" style={{ left: `calc(${a.value}% - 8px)` }} /></div>
            <p className="mt-1 text-xs text-ink-300">{a.note}</p></div>
        ))}</div>
        <ul className="mt-4 space-y-1 text-sm text-ink-200">{s.facts.map((f) => <li key={f} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-400" /><span className="flex-1">{f}</span></li>)}</ul>
        <div className="mt-4 text-xs text-ink-300 space-y-0.5"><div>As White you open with: {top(s.firstMoves.white)}</div><div>Against 1.e4: {top(s.firstMoves.vsE4)}</div><div>Against 1.d4: {top(s.firstMoves.vsD4)}</div></div>
      </Card>
      <Card title="Style Mirror">
        {s.mirror ? <>
          <div className="h-display text-2xl">{s.mirror.archetype.name}</div>
          <p className="text-sm text-ink-300">{s.mirror.archetype.tagline} {s.mirror.match}% match.</p>
          <p className="mt-2 text-sm">{s.mirror.summary}</p>
          <div className="label mt-4 mb-1">Study to round out your game</div>
          <ul className="text-sm space-y-1">{s.mirror.archetype.study.map((x) => <li key={x} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-400" /><span className="flex-1">{x}</span></li>)}</ul>
          <div className="label mt-4 mb-1">All types</div>
          <div className="grid gap-2">{ARCHETYPES.map((a) => <div key={a.id} className={`rounded-lg px-3 py-2 text-sm ${a.id === s.mirror!.archetype.id ? 'bg-ink-700' : 'bg-ink-900'}`}><b>{a.name}</b><div className="text-xs text-ink-300">{a.tagline}</div></div>)}</div>
        </> : <p className="text-sm text-ink-300">Needs a few more games.</p>}
      </Card>
      <Card title="What this means for your openings" className="lg:col-span-2">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {c.recs.filter((r) => r.kind === 'fit' || r.kind === 'stretch').slice(0, 6).map((r) => (
            <button key={r.name + r.kind} onClick={() => go(r.courseId ? `openings/course/${r.courseId}` : 'openings')} className="rounded-lg bg-ink-900 p-3 text-left hover:bg-ink-800">
              <div className="text-xs font-bold text-brass-300">{r.kind === 'fit' ? 'Fits your style' : 'Something new'}, {r.color === 'w' ? 'White' : 'Black'}</div>
              <div className="font-semibold">{r.name}</div><p className="text-xs text-ink-300 mt-1">{r.why}</p>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

function DnaView({ c }: { c: CoachState }) {
  if (!c.habits.length) return <Empty>No repeating habits found yet: either you have few reviewed games, or your mistakes don't repeat (good!).</Empty>;
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {c.habits.map((h, i) => (
        <Card key={h.id} title={<span><span className="mr-2 text-ink-300">{i + 1}.</span>{h.name}</span>} right={<span className="chip">{h.count}× in {h.games} games</span>}>
          <p className="text-sm text-ink-200">{h.text}</p>
          <p className="mt-2 text-sm"><span className="text-good font-semibold">Fix:</span> {h.fix}</p>
          <div className="mt-2 flex flex-wrap gap-1">{h.examples.slice(0, 6).map((e) => <button key={e.gameId + e.ply} className="chip hover:bg-ink-700" onClick={() => go(`review/${e.gameId}/${e.ply}`)}>{e.san}</button>)}</div>
          <button className="btn btn-primary btn-sm mt-3" onClick={() => go(`training/session/habit/${h.id}`)}>Practise these positions</button>
        </Card>
      ))}
    </div>
  );
}

function InsightsView({ c }: { c: CoachState }) {
  const pts = c.shadow.points.map((p, i) => ({ i: i + 1, v: p.v, date: fmtDate(p.date) }));
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card title="2500 Shadow" right={<span className="text-xs text-ink-300">a 2500 manages about {SHADOW_TARGET}%</span>}>
        <p className="text-sm text-ink-300">Share of your moves (out of book) within 2% winning chances of Stockfish's best: the quality a 2500 player keeps up for a whole game.</p>
        {pts.length > 1 ? <div className="h-48 mt-2"><ResponsiveContainer><LineChart data={pts}><CartesianGrid stroke="#3a3835" vertical={false} /><XAxis dataKey="i" stroke="#9b9893" fontSize={11} /><YAxis domain={[30, 100]} stroke="#9b9893" fontSize={11} /><ReferenceLine y={SHADOW_TARGET} stroke="#81b64c" strokeDasharray="4 4" /><Tooltip contentStyle={{ background: '#1f1d1a', border: '1px solid #4b4847', borderRadius: 8, color: '#f1f0ee', fontSize: 12 }} /><Line dataKey="v" stroke="#3987e5" dot={false} strokeWidth={2} /></LineChart></ResponsiveContainer></div> : <p className="mt-2 text-sm text-ink-300">Needs a few reviewed games.</p>}
      </Card>
      <Card title="Calculation horizon">
        <p className="text-sm text-ink-200">{c.horizon.text}</p>
        <div className="mt-3 grid grid-cols-4 gap-2 text-center">{c.horizon.byDepth.map((d) => <div key={d.depth} className="rounded-lg bg-ink-900 p-2"><div className="label">{d.depth}-move</div><div className="font-semibold tabular-nums">{d.chances ? `${Math.round((d.completed / d.chances) * 100)}%` : '–'}</div><div className="text-xs text-ink-300">{d.chances} chances</div></div>)}</div>
        <button className="btn btn-sm mt-3" onClick={() => go('train/visualize')}>Train beyond your horizon</button>
      </Card>
      <Card title="Tilt guard">
        {c.tilt.facts.length ? <ul className="space-y-1 text-sm">{c.tilt.facts.map((f) => <li key={f} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-400" /><span className="flex-1">{f}</span></li>)}</ul> : <p className="text-sm text-ink-300">No tilt pattern detected.</p>}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">{c.tilt.afterLosses.map((x) => <div key={x.streak} className="rounded-lg bg-ink-900 p-2"><div className="label">after {x.streak}{x.streak === 2 ? '+' : ''} loss{x.streak === 1 ? '' : 'es'}</div><div className="font-semibold tabular-nums">{x.accuracy?.toFixed(0) ?? '–'}%</div><div className="text-xs text-ink-300">{x.games} games</div></div>)}</div>
        <div className="mt-2 grid grid-cols-4 gap-2 text-center">{c.tilt.byHour.map((h) => <div key={h.label} className="rounded-lg bg-ink-900 p-2"><div className="label">{h.label}</div><div className="font-semibold tabular-nums text-sm">{h.accuracy?.toFixed(0) ?? '–'}%</div></div>)}</div>
      </Card>
      <Card title="Chess language">
        <p className="text-sm text-ink-200">{c.language.text}</p>
        <button className="btn btn-sm mt-3" onClick={() => go('train/language')}>Train it</button>
      </Card>
      <Card title="Repertoire holes" className="lg:col-span-2">
        {c.holes.length ? <ul className="space-y-2">{c.holes.slice(0, 8).map((h, i) => <li key={i} className="flex items-start justify-between gap-3 text-sm"><span><span className="chip mr-2">{h.color === 'w' ? 'White' : 'Black'}</span><Explained text={h.text} /></span><button className="btn btn-sm shrink-0" onClick={() => go(`openings/hole/${h.color}/${encodeURIComponent(h.uciPath.join(','))}`)}>Drill</button></li>)}</ul> : <p className="text-sm text-ink-300">No holes found yet.</p>}
      </Card>
    </div>
  );
}
