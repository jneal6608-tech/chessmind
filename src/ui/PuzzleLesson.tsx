// Shown after every puzzle: the idea, why your move failed, why the answer works.
import { useEffect, useMemo, useState } from 'react';
import type { Exercise } from '../training/types';
import type { PuzzleOutcome } from './PuzzleBoard';
import { CoachSays } from './Coach';
import { Explained } from './Explained';
import { Spinner } from './common';
import { THEME_LABEL } from '../training/themes';
import { THEME_GUIDE } from '../data/themeGuides';
import { coachEngine } from '../engine/browser';
import { storyFor, tryIdea, type Verdict } from '../coach/teach';
import type { levelFor } from '../coach/explain';

/** What to take away: the idea, why your move failed, and why the answer works. */
export function PuzzleLesson({ ex, res, level, weak }: { ex: Exercise; res: PuzzleOutcome; level: ReturnType<typeof levelFor>; weak?: string }) {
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
