// Behind "More" after a wrong try: what happens after that move, step by step.
import { useEffect, useState } from 'react';
import { coachEngine } from '../engine/browser';
import { tryIdea, type Verdict } from '../coach/teach';
import type { CoachLevel } from '../coach/explain';
import { Explained } from './Explained';
import { Spinner } from './common';

export function WhyNot({ fen, uci, san, level }: { fen: string; uci: string; san: string; level: CoachLevel }) {
  const [v, setV] = useState<Verdict | null | 'none'>(null);
  useEffect(() => {
    let live = true; setV(null);
    tryIdea(coachEngine, fen, uci, level).then((x) => { if (live) setV(x); }).catch(() => { if (live) setV('none'); });
    return () => { live = false; };
  }, [fen, uci]);
  if (v === 'none') return null;
  return (
    <div className="rounded-lg bg-ink-900 p-3 text-sm">
      <div className="label">After {san}</div>
      {!v ? <p className="mt-1 flex items-center gap-2 text-ink-300"><Spinner /> Checking it…</p> : <>
        <p className="mt-1"><Explained text={v.reason} /></p>
        <ol className="mt-1 space-y-0.5">{v.story.slice(0, 5).map((s, i) => <li key={i} className="text-ink-300"><span className="mr-1 text-ink-400">{i + 1}.</span><Explained text={s.text} /></li>)}</ol>
        <p className="mt-1 text-ink-300">Result: <b className="text-ink-100">{v.result}</b>.</p>
      </>}
    </div>
  );
}
