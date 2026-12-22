// Woodpecker cycles: one fixed set, solved again and again, faster each time.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Card, Segmented, Spinner } from '../common';
import { CoachSays } from '../Coach';
import { Explained } from '../Explained';
import { PuzzleBoard, type PuzzleOutcome } from '../PuzzleBoard';
import { DrillShell, DrillLayout } from './common';
import { attempts as AT, kv } from '../../store/db';
import { uid } from '../../chess/util';
import { buildWoodSet, cycleStats, currentCycle, recordWood, nextItem, targetMs, fmtMs, MAX_CYCLES, type WoodSet } from '../../training/woodpecker';
import type { AppData } from '../../services/data';
import { useCoach } from '../../services/coach';

export function WoodpeckerTrainer({ data }: { data: AppData }) {
  const coach = useCoach(data);
  const [set, setSet] = useState<WoodSet | null | undefined>(undefined);
  const [size, setSize] = useState<'25' | '50' | '100'>('50');
  const [solving, setSolving] = useState(false);
  const [last, setLast] = useState<PuzzleOutcome | null>(null);
  const [now, setNow] = useState(Date.now());
  const t0 = useRef(Date.now());
  const byId = useMemo(() => new Map(data.exercises.map((e) => [e.id, e])), [data.exercises]);
  useEffect(() => { kv.get<WoodSet>('woodpecker').then((s) => setSet(s ?? null)); }, []);
  useEffect(() => { if (!solving) return; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [solving]);
  const save = async (s: WoodSet | null) => { setSet(s); await kv.set('woodpecker', s); };
  if (set === undefined) return <DrillShell page title="Woodpecker" icon="cycle" marks={[]}><Spinner /></DrillShell>;
  const intro = <>The Woodpecker Method: one fixed set of tactics, solved in <b>cycles</b>. Cycle 1 slowly and accurately; every next cycle in about <b>half the time</b>, until the patterns fire instantly. The set starts with puzzles you missed and positions from your own games.</>;
  if (!set) {
    return (
      <DrillShell page title="Woodpecker" icon="cycle" marks={[]} intro={intro}>
        <Card className="max-w-lg ">
          <p className="text-sm">How big a set? Bigger sets take longer per cycle but teach more patterns.</p>
          <div className="mt-3"><Segmented value={size} onChange={setSize} options={[{ value: '25', label: '25 puzzles' }, { value: '50', label: '50' }, { value: '100', label: '100' }]} /></div>
          <button className="btn btn-primary mt-4 w-full" onClick={() => save(buildWoodSet(data.exercises, data.attempts, coach?.skills.anchor.rating ?? 1300, Number(size)))}>Build my set</button>
        </Card>
      </DrillShell>
    );
  }
  const cyc = currentCycle(set);
  const target = targetMs(set);
  const stats = set.cycles.map((c) => cycleStats(set, c));
  const curStats = cyc ? cycleStats(set, cyc) : null;
  const id = cyc ? nextItem(set, cyc) : null;
  const ex = id ? byId.get(id) : undefined;
  async function done(o: PuzzleOutcome) {
    if (!set || !cyc || !ex) return;
    setLast(o);
    const ms = Date.now() - t0.current;
    const next = recordWood(set, cyc, ex.id, { ok: o.success, ms });
    await save(next);
    await AT.add({ id: uid(), exerciseId: ex.id, date: Date.now(), success: o.success, timeMs: ms, theme: ex.theme, kind: ex.kind, rating: ex.rating, hints: 0, mode: 'woodpecker' });
    setTimeout(() => { setLast(null); t0.current = Date.now(); if (cycleStats(next, next.cycles[next.cycles.length - 1]).finished) setSolving(false); }, o.success ? 400 : 1600);
  }
  if (solving && cyc && ex) {
    const spent = (curStats?.timeMs ?? 0) + (now - t0.current);
    return (
      <DrillShell title={`Woodpecker, cycle ${cyc.n}`} icon="cycle" marks={Object.values(cyc.results).map((r) => r.ok)}
        right={<span className={`text-sm tabular-nums ${target && spent > target ? 'text-mistake' : 'text-ink-300'}`}>{fmtMs(spent)}{target ? ` / target ${fmtMs(target)}` : ''}</span>}>
        <DrillLayout board={<PuzzleBoard key={ex.id + cyc.n} ex={ex} theme={data.settings.boardTheme} onDone={done} />}
          side={<div>
            <div className="label">Puzzle {(curStats?.done ?? 0) + 1} of {set.size}</div>
            <div className="mt-1 h-1.5 rounded-full bg-ink-700"><div className="h-full rounded-full bg-brass-400" style={{ width: `${((curStats?.done ?? 0) / set.size) * 100}%` }} /></div>
            {last && <p className={`mt-2 text-sm font-semibold ${last.success ? 'text-good' : 'text-mistake'}`}>{last.success ? 'Correct' : 'Missed: see the green arrow.'}</p>}
            {last && !last.success && <p className="text-xs text-ink-300"><Explained text={ex.explanation} /></p>}
            <p className="mt-3 text-xs text-ink-400">{cyc.n === 1 ? 'Cycle 1: accuracy first. Take the time you need.' : 'Trust the pattern: you have seen this one before.'} You can stop any time; progress is saved.</p>
            <button className="btn btn-ghost btn-sm mt-2" onClick={() => setSolving(false)}>Pause</button>
          </div>} />
      </DrillShell>
    );
  }
  return (
    <DrillShell page title="Woodpecker" icon="cycle" marks={[]} intro={intro}>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card title={`Your set: ${set.size} puzzles`} right={<span className="text-xs text-ink-400">started {new Date(set.created).toLocaleDateString()}</span>}>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-ink-400 text-xs"><th className="py-1">Cycle</th><th>Solved</th><th>Accuracy</th><th>Time</th><th>Days</th></tr></thead>
            <tbody>{stats.map((s) => <tr key={s.n} className="border-t border-ink-800"><td className="py-1.5">{s.n}</td><td>{s.done}/{s.total}</td><td>{Math.round(s.accuracy * 100)}%</td><td className="tabular-nums">{fmtMs(s.timeMs)}</td><td>{s.finished ? s.days : '–'}</td></tr>)}
              {!stats.length && <tr><td colSpan={5} className="py-2 text-ink-400">No cycles yet.</td></tr>}</tbody>
          </table></div>
          {stats.filter((s) => s.finished).length >= 2 && (() => { const f = stats.filter((s) => s.finished); const a = f[0], b = f[f.length - 1]; return <p className="mt-3 text-sm text-good">Cycle {b.n} took {Math.round((b.timeMs / a.timeMs) * 100)}% of cycle 1's time at {Math.round(b.accuracy * 100)}% accuracy. That speed-up is the patterns becoming automatic.</p>; })()}
        </Card>
        <div className="space-y-3">
          {cyc ? (
            <Card className="">
              <CoachSays text={cyc.n === 1 ? 'Cycle 1: solve every puzzle carefully, calculating to the end. Speed comes later.' : `Cycle ${cyc.n}: ${target ? `aim for ${fmtMs(target)} in total, about half of last time` : 'faster than last time'}. Rest a day or two between cycles.`} />
              <button className="btn btn-primary mt-3 w-full py-3" onClick={() => { t0.current = Date.now(); setSolving(true); }}>{curStats?.done ? `Continue cycle ${cyc.n} (${curStats.done}/${set.size})` : `Start cycle ${cyc.n}`}</button>
            </Card>
          ) : <Card><p className="text-sm">All {MAX_CYCLES} cycles done: these patterns are yours. Build a new set to keep going.</p></Card>}
          <button className="btn btn-sm btn-ghost" onClick={() => { if (confirm('Start over with a new set? Your cycle history for this set is removed.')) void save(null); }}>New set</button>
        </div>
      </div>
    </DrillShell>
  );
}
