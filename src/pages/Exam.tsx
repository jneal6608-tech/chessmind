// MONTHLY EXAM: the same kind of test every month, 16 engine-verified
// positions across tactics, defence, calculation, imagination and endgames.
// One try each, no hints. Compare month to month to see real improvement
// without the noise of game results.
import { useEffect, useMemo, useState } from 'react';
import { Page, Card, Spinner } from '../ui/common';
import { useAppData } from '../services/data';
import { useCoach } from '../services/coach';
import { PuzzleBoard } from '../ui/PuzzleBoard';
import { CoachSays } from '../ui/Coach';
import { BANK } from '../training/bank';
import { brilliantHunt, rng, shuffle } from '../training/drills';
import { resultPerformance } from '../analysis/ratingModel';
import { attempts as AT, kv } from '../store/db';
import { uid } from '../chess/util';
import type { Exercise } from '../training/types';

const SECTIONS = [
  { key: 'tactics', label: 'Tactics', n: 4, pick: (e: Exercise) => e.theme !== 'defense' && e.phase !== 'endgame' && e.solution.length >= 1 },
  { key: 'defence', label: 'Defence', n: 3, pick: (e: Exercise) => e.theme === 'defense' || e.theme === 'mating_threat' },
  { key: 'calculation', label: 'Calculation', n: 3, pick: (e: Exercise) => e.solution.length >= 3 },
  { key: 'imagination', label: 'Imagination', n: 3, pick: (e: Exercise) => brilliantHunt().some((x) => x.ex.id === e.id) },
  { key: 'endgame', label: 'Endgames', n: 3, pick: (e: Exercise) => e.phase === 'endgame' },
] as const;
interface ExamResult { month: string; date: number; level: number; items: { id: string; section: string; rating: number; ok: boolean }[] }
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function ExamPage() {
  const [data] = useAppData();
  const coach = useCoach(data);
  const [past, setPast] = useState<Record<string, ExamResult>>({});
  const [run, setRun] = useState<{ list: { ex: Exercise; section: string }[]; i: number; items: ExamResult['items'] } | null>(null);
  useEffect(() => { kv.get<Record<string, ExamResult>>('exams').then((x) => setPast(x ?? {})); }, []);
  const level = coach?.skills.anchor.rating ?? 1200;
  const month = monthKey();
  const build = useMemo(() => () => {
    const r = rng([...month].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
    const pool = BANK.filter((e) => e.source === 'bank' && e.goal === 'best');
    const used = new Set<string>();
    const list: { ex: Exercise; section: string }[] = [];
    for (const s of SECTIONS) {
      // Spread difficulty around your level: one easier, the rest at and above it.
      const cand = shuffle(pool.filter((e) => s.pick(e) && !used.has(e.id)), r).sort((a, b) => Math.abs(a.rating - level) - Math.abs(b.rating - level)).slice(0, 30);
      for (const e of shuffle(cand, r).slice(0, s.n)) { used.add(e.id); list.push({ ex: e, section: s.key }); }
    }
    return list;
  }, [month, level]);
  if (!data || !coach) return <Page title="Monthly exam"><Spinner /></Page>;
  const months = Object.values(past).sort((a, b) => a.date - b.date);
  const perf = (res: ExamResult, sec?: string) => resultPerformance(res.items.filter((x) => !sec || x.section === sec).map((x) => ({ score: x.ok ? 1 : 0, opp: x.rating })));
  if (run && run.i < run.list.length) {
    const it = run.list[run.i];
    return (
      <div className="mx-auto w-full max-w-[1180px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
        <div className="mb-3 flex justify-between items-end px-2 sm:px-0"><div><span className="text-xs text-ink-400">Monthly exam · {month}</span><h1 className="h-display text-xl">{SECTIONS.find((s) => s.key === it.section)!.label} · {run.i + 1}/{run.list.length}</h1></div>
          <div className="flex gap-1">{run.list.map((_, j) => <span key={j} className={`h-2.5 w-2.5 rounded-full ${j < run.items.length ? (run.items[j].ok ? 'bg-good' : 'bg-blunder') : j === run.i ? 'bg-brass-400' : 'bg-ink-600'}`} />)}</div></div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
          <div className="mx-auto w-full max-w-[min(100%,calc(100vh-170px))]"><PuzzleBoard key={it.ex.id} ex={it.ex} theme={data.settings.boardTheme} onDone={async (o) => {
            await AT.add({ id: uid(), exerciseId: it.ex.id, date: Date.now(), success: o.success, timeMs: o.timeMs, theme: it.ex.theme, kind: it.ex.kind, rating: it.ex.rating, hints: 0, mode: 'exam' });
            const items = [...run.items, { id: it.ex.id, section: it.section, rating: it.ex.rating, ok: o.success }];
            setTimeout(async () => {
              if (items.length >= run.list.length) {
                const res: ExamResult = { month, date: Date.now(), level, items };
                const next = { ...past, [month]: res };
                setPast(next); await kv.set('exams', next);
              }
              setRun({ ...run, i: run.i + 1, items });
            }, 700);
          }} /></div>
          <Card><p className="text-sm">One try, no hints, no feedback until the end. Take your time: there is no clock.</p></Card>
        </div>
      </div>
    );
  }
  const cur = past[month];
  return (
    <Page title="Monthly exam" subtitle="16 positions across tactics, defence, calculation, imagination and endgames, once a month. It measures your thinking without the noise of game results.">
      {!cur ? (
        <Card className="card-hi max-w-xl">
          <CoachSays text={`This month's exam is ready: ${SECTIONS.map((s) => `${s.n} ${s.label.toLowerCase()}`).join(', ')}. Pitched around your level (${level}). About 20 minutes.`} />
          <button className="btn btn-primary mt-4 w-full py-3" onClick={() => setRun({ list: build(), i: 0, items: [] })}>Start the {month} exam</button>
        </Card>
      ) : (
        <Card className="card-hi" title={`${month}: ${cur.items.filter((x) => x.ok).length}/${cur.items.length}`}>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            {SECTIONS.map((s) => { const p = perf(cur, s.key); const prev = months.filter((m) => m.month !== month).pop(); const pp = prev ? perf(prev, s.key) : null; return (
              <div key={s.key} className="rounded-lg bg-ink-900 p-3"><div className="label !text-[10px]">{s.label}</div><div className="text-xl font-semibold tabular-nums">{p ?? '—'}</div><div className="text-[11px] text-ink-400">{cur.items.filter((x) => x.section === s.key && x.ok).length}/{s.n}{pp && p ? ` · ${p - pp >= 0 ? '+' : ''}${p - pp} vs last` : ''}</div></div>); })}
          </div>
          {cur.items.some((x) => !x.ok) && <div className="mt-3"><div className="label mb-1">Missed: learn them now</div><div className="flex flex-wrap gap-1.5">{cur.items.filter((x) => !x.ok).map((x) => <a key={x.id} className="chip hover:border-brass-500" href={`#/training/solve/${x.id}`}>{SECTIONS.find((s) => s.key === x.section)?.label} · {x.rating}</a>)}</div></div>}
          <p className="mt-3 text-sm text-ink-300">Exam performance: <b>{perf(cur)}</b>. Next exam: {new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.</p>
        </Card>
      )}
      {months.length > 0 && (
        <Card className="mt-5" title="History">
          <div className="divide-y divide-ink-800">{months.slice().reverse().map((m) => <div key={m.month} className="flex justify-between py-2 text-sm"><span>{m.month}</span><span className="tabular-nums">{m.items.filter((x) => x.ok).length}/{m.items.length} · performance {perf(m)}</span></div>)}</div>
        </Card>
      )}
    </Page>
  );
}
