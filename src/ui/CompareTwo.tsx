// Behind "More": the full comparison of two moves, worked out when you open it.
import { useEffect, useState } from 'react';
import { analyzeCandidates, compareMoves, type Comparison } from '../coach/compare';
import { coachEngine } from '../engine/browser';
import { WhyBetter } from './WhyBetter';
import { Spinner } from './common';

export function CompareTwo({ fen, a, b, title }: { fen: string; a: string; b: string; title?: string }) {
  const [c, setC] = useState<Comparison | null>(null);
  useEffect(() => {
    let live = true; setC(null);
    analyzeCandidates(coachEngine, fen, [a, b], 14).then((cs) => {
      const x = cs.find((m) => m.uci === a), y = cs.find((m) => m.uci === b);
      if (live && x && y) setC(compareMoves(fen, x, y));
    }).catch(() => undefined);
    return () => { live = false; };
  }, [fen, a, b]);
  return c ? <WhyBetter c={c} title={title} /> : <p className="flex items-center gap-2 text-sm text-ink-300"><Spinner /> Comparing the two moves…</p>;
}
