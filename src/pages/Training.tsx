// TRAINING: daily challenge, weakness training, tactics, endgames, your own
// mistakes and spaced-repetition reviews.
import { useEffect, useState } from 'react';
import { Page, Card, Empty, Spinner } from '../ui/common';
import { Icon } from '../ui/Icon';
import { Solver, type SolveResult } from '../ui/Solver';
import { TrainPage } from './Train';
import { useAppData, type AppData } from '../services/data';
import { daily as DAILY } from '../store/db';
import { buildDaily, todayKey } from '../training/daily';
import { buildSession } from '../training/session';
import { WEAKNESS, THEME_LABEL } from '../training/themes';
import { go } from '../services/router';
import type { Exercise } from '../training/types';
import type { DailySession } from '../store/db';


export function TrainingPage({ route }: { route: string[] }) {
  const [data] = useAppData();
  if (!data) return <Page title="Training"><Spinner /></Page>;
  const [sub, a, b] = route;
  if (sub === 'solve' && a) return <SingleExercise data={data} id={a} />;
  if (sub === 'session' && a) return <Session data={data} mode={a} theme={b} />;
  return <TrainPage route={[]} />;
}

function Session({ data, mode, theme }: { data: AppData; mode: string; theme?: string }) {
  const [list, setList] = useState<Exercise[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [results, setResults] = useState<(SolveResult | undefined)[]>([]);
  const [dailyRec, setDailyRec] = useState<DailySession | null>(null);
  useEffect(() => {
    (async () => {
      let d: DailySession | undefined;
      if (mode === 'daily') {
        d = await DAILY.get(todayKey());
        if (!d) { d = buildDaily(data); await DAILY.put(d); }
        setDailyRec(d);
        const firstOpen = d.items.findIndex((i) => !d!.done[i.exerciseId]);
        setIdx(firstOpen < 0 ? 0 : firstOpen);
      }
      setList(await buildSession(data, mode, theme, d));
    })();
    // A session is fixed once built, even as attempts update the data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, theme]);
  if (!list) return <Page title="Training"><Spinner /></Page>;
  const title = mode === 'region' ? `Positions: ${theme?.replace(/^sq-/, 'square ').replace(/^file-(.)/, '$1-file').replace(/^(attack|defence)-/, '$1 on the ') ?? ''}` : mode === 'habit' ? 'Mistake DNA practice' : mode === 'daily' ? 'Daily challenge' : mode === 'weakness' ? `Weakness: ${theme ? WEAKNESS[theme]?.label : 'top priorities'}` : mode === 'tactics' ? `Tactics${theme ? ': ' + THEME_LABEL[theme] : ''}` : mode === 'endgame' ? 'Endgames' : mode === 'egtactics' ? 'Endgame tactics' : mode === 'mistakes' ? 'Your mistakes' : 'Reviews';
  if (!list.length) return <Page title={title}><Empty>Nothing to practise here yet. {mode === 'mistakes' ? 'Play or import games: your mistakes will appear here after analysis.' : mode === 'review' ? 'No reviews are due. Come back tomorrow.' : ''} <a href="#/train" className="underline text-brass-300">Back to training</a></Empty></Page>;
  const back = ['mistakes', 'review', 'tactics', 'egtactics'].includes(mode) ? 'puzzles' : mode === 'region' ? 'progress/map' : mode === 'habit' ? 'progress/dna' : 'train';
  const finished = idx >= list.length;
  const ex = list[Math.min(idx, list.length - 1)];
  const doneCount = results.filter(Boolean).length;
  const succ = results.filter((r) => r?.success).length;

  async function onDone(r: SolveResult) {
    setResults((rs) => { const n = rs.slice(); n[idx] = r; return n; });
    if (mode === 'daily' && dailyRec) {
      const done = { ...dailyRec.done, [ex.id]: true };
      const all = dailyRec.items.every((i) => done[i.exerciseId]);
      const next = { ...dailyRec, done, completedAt: all ? (dailyRec.completedAt ?? Date.now()) : dailyRec.completedAt };
      setDailyRec(next); await DAILY.put(next);
    }
  }
  if (finished) return (
    <Page title={title} icon="trophy">
      <Card className="max-w-lg mx-auto text-center">
        <div className="h-display text-6xl">{succ}/{doneCount}</div>
        <p className="mt-2 font-bold text-ink-200">{mode === 'daily' && dailyRec?.completedAt ? 'Daily challenge complete' : 'solved this session'}</p>
        <div className="mt-4 space-y-1 text-left">{list.map((e, i) => results[i] && <button key={e.id} className="row !py-2" onClick={() => go(`training/solve/${e.id}`)}><Icon name={results[i]!.success ? 'check' : 'cross'} size={24} /><span className="flex-1 text-sm font-bold">{e.title ?? THEME_LABEL[e.theme] ?? 'Exercise'}</span><span className="text-xs text-ink-300">{e.source === 'game' ? 'your game' : e.rating}</span></button>)}</div>
        <p className="mt-3 text-sm text-ink-300">Missed positions come back in your reviews tomorrow.</p>
        <div className="mt-5 flex justify-center gap-2"><a className="btn" href={`#/${back}`}>Done</a><button className="btn btn-primary" onClick={async () => { const l = await buildSession(data, mode, theme, dailyRec ?? undefined); setList(l); setIdx(0); setResults([]); }}>New session</button></div>
      </Card>
    </Page>
  );
  return (
    <Solver key={ex.id + idx} ex={ex} mode={mode} onDone={onDone} onNext={() => setIdx(idx + 1)} title={title} icon={mode === 'daily' ? 'calendar' : mode === 'review' ? 'brain' : mode === 'mistakes' ? 'retry' : 'target'} back={back}
      right={<span className="text-sm text-ink-300 tabular-nums">{idx + 1}/{list.length}</span>}
      progress={<div className="flex gap-1">{list.map((e, i) => <button key={e.id} onClick={() => setIdx(i)} aria-label={`Exercise ${i + 1}`} className={`h-2 flex-1 rounded-full ${results[i] ? (results[i]!.success ? 'bg-good' : 'bg-blunder') : dailyRec?.done[e.id] ? 'bg-ink-400' : i === idx ? 'bg-ink-100' : 'bg-ink-600'}`} />)}</div>}
      onEnd={() => setIdx(list.length)} />
  );
}

function SingleExercise({ data, id }: { data: AppData; id: string }) {
  const ex = data.exercises.find((e) => e.id === id);
  if (!ex) return <Page title="Exercise"><Empty>Exercise not found.</Empty></Page>;
  return <Solver ex={ex} mode="single" title={ex.title ?? THEME_LABEL[ex.theme] ?? 'Exercise'} icon="puzzle" back={() => history.back()} />;
}
