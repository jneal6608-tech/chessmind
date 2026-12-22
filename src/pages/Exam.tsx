// MONTHLY EXAM: the same kind of test every month, 16 engine-verified
// positions across tactics, defence, calculation, imagination and endgames.
// One try each, no hints. Compare month to month to see real improvement
// without the noise of game results.
import { useEffect, useState } from 'react';
import { Page, Card, Spinner, BoardLayout, Panel } from '../ui/common';
import { useAppData } from '../services/data';
import { useCoach } from '../services/coach';
import { PuzzleBoard } from '../ui/PuzzleBoard';
import { CoachSays } from '../ui/Coach';
import { buildExam, SECTIONS } from '../training/exam';
import { resultPerformance } from '../analysis/ratingModel';
import { attempts as AT, kv } from '../store/db';
import { uid } from '../chess/util';
import type { Exercise } from '../training/types';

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
  if (!data || !coach) return <Page title="Monthly exam" icon="trophy"><Spinner /></Page>;
  const months = Object.values(past).sort((a, b) => a.date - b.date);
  const perf = (res: ExamResult, sec?: string) => resultPerformance(res.items.filter((x) => !sec || x.section === sec).map((x) => ({ score: x.ok ? 1 : 0, opp: x.rating })));
  if (run && run.i < run.list.length) {
    const it = run.list[run.i];
    return (
      <BoardLayout board={<PuzzleBoard key={it.ex.id} ex={it.ex} theme={data.settings.boardTheme} onDone={async (o) => {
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
          }} />}
        panel={<Panel title="Monthly exam" icon="trophy" back={() => setRun(null)} right={<span className="text-sm tabular-nums text-ink-300">{run.i + 1}/{run.list.length}</span>}
          footer={<div className="flex gap-1">{run.list.map((_, j) => <span key={j} className={`h-2 flex-1 rounded-full ${j < run.items.length ? 'bg-brass-400' : j === run.i ? 'bg-ink-100' : 'bg-ink-600'}`} />)}</div>}>
          <h2 className="mb-3 text-xl font-extrabold">{SECTIONS.find((s) => s.key === it.section)!.label}</h2>
          <CoachSays text={`${it.ex.fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move. One try, no hints, and the results come at the end. There is no clock, so take your time.`} />
        </Panel>} />
    );
  }
  const cur = past[month];
  return (
    <Page title="Monthly exam" icon="trophy" subtitle="16 positions across tactics, defence, calculation, imagination and endgames, once a month. It measures your thinking without the noise of game results.">
      {!cur ? (
        <Card className=" max-w-xl">
          <CoachSays text={`This month's exam is ready: ${SECTIONS.map((s) => `${s.n} ${s.label.toLowerCase()}`).join(', ')}. Pitched around your level (${level}). About 20 minutes.`} />
          <button className="btn btn-primary mt-4 btn-lg w-full" onClick={() => setRun({ list: buildExam(month, level), i: 0, items: [] })}>Start the {month} exam</button>
        </Card>
      ) : (
        <Card className="" title={`${month}: ${cur.items.filter((x) => x.ok).length}/${cur.items.length}`}>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            {SECTIONS.map((s) => { const p = perf(cur, s.key); const prev = months.filter((m) => m.month !== month).pop(); const pp = prev ? perf(prev, s.key) : null; return (
              <div key={s.key} className="rounded-lg bg-ink-900 p-3"><div className="label ">{s.label}</div><div className="text-xl font-semibold tabular-nums">{p ?? '–'}</div><div className="text-xs text-ink-300">{cur.items.filter((x) => x.section === s.key && x.ok).length}/{s.n}{pp && p ? `, ${p - pp >= 0 ? '+' : ''}${p - pp} vs last` : ''}</div></div>); })}
          </div>
          {cur.items.some((x) => !x.ok) && <div className="mt-3"><div className="label mb-1">Missed: learn them now</div><div className="flex flex-wrap gap-1.5">{cur.items.filter((x) => !x.ok).map((x) => <a key={x.id} className="chip hover:bg-ink-700" href={`#/training/solve/${x.id}`}>{SECTIONS.find((s) => s.key === x.section)?.label} {x.rating}</a>)}</div></div>}
          <p className="mt-3 text-sm text-ink-300">Exam performance: <b>{perf(cur)}</b>. Next exam: {new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.</p>
        </Card>
      )}
      {months.length > 0 && (
        <Card className="mt-5" title="History">
          <div className="divide-y divide-ink-800">{months.slice().reverse().map((m) => <div key={m.month} className="flex justify-between py-2 text-sm"><span>{m.month}</span><span className="tabular-nums">{m.items.filter((x) => x.ok).length}/{m.items.length}, performance {perf(m)}</span></div>)}</div>
        </Card>
      )}
    </Page>
  );
}
