// A short set of puzzles with a clear end: lesson challenges and opening
// puzzles. Returns the board, the coach and the panel parts, so it fits any screen.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Exercise } from '../training/types';
import type { AppData } from '../services/data';
import { MiniBoard } from './MiniBoard';
import { CoachSays } from './Coach';
import { Spinner } from './common';
import { THEME_LABEL } from '../training/themes';
import { recordAttempt } from '../training/record';
import { useCoachedPuzzle } from './useCoachedPuzzle';

export interface SetParts { board: ReactNode; coach?: ReactNode; body: ReactNode; footer: ReactNode }
export function PuzzleSet({ load, data, mode, onEnd, children }: { load: () => Promise<Exercise[]>; data: AppData; mode: string; onEnd: (right: number, total: number) => void; children: (p: SetParts) => ReactNode }) {
  const [list, setList] = useState<Exercise[] | null>(null);
  const [i, setI] = useState(0);
  const [marks, setMarks] = useState<boolean[]>([]);
  const loader = useRef(load);
  useEffect(() => { let live = true; loader.current().then((l) => { if (live) setList(l); }).catch(() => { if (live) setList([]); }); return () => { live = false; }; }, []);
  const ex = list?.[i] ?? null;
  const p = useCoachedPuzzle({
    ex, data, body: ex && mode === 'lesson' && THEME_LABEL[ex.theme] ? `The idea: ${THEME_LABEL[ex.theme].toLowerCase()}.` : undefined,
    onResult: (r) => { setMarks((m) => [...m, r.success && r.hints === 0]); void recordAttempt(ex!, { success: r.success, timeMs: r.timeMs, hints: r.hints, mode }); },
  });
  const empty = <MiniBoard theme={data.settings.boardTheme} coords={false} />;
  if (!list) return children({ board: empty, body: <p className="flex items-center gap-2 text-sm"><Spinner /> Choosing challenges at your level…</p>, footer: null });
  if (!ex) return children({ board: empty, coach: <CoachSays size={48} text="These challenges need a connection the first time you open them." />, body: null, footer: <button className="btn w-full" onClick={() => onEnd(0, 0)}>Continue without them</button> });
  const next = () => (i + 1 >= list.length ? onEnd(marks.filter(Boolean).length, list.length) : setI(i + 1));
  return children({
    board: p.board, coach: p.coach,
    body: (
      <>
        <div className="flex gap-1.5">{list.map((e, k) => <span key={e.id} className={`h-2 flex-1 rounded-full ${k < marks.length ? (marks[k] ? 'bg-good' : 'bg-blunder') : k === i ? 'bg-ink-100' : 'bg-ink-600'}`} />)}</div>
        <div className="mt-2 mb-3 flex justify-between text-xs text-ink-300 tabular-nums"><span>{i + 1} of {list.length}</span><span>{ex.rating}</span></div>
        {p.more}
      </>
    ),
    footer: p.ended ? <div className="flex gap-2">{!p.res?.success && <button className="btn flex-1" onClick={p.again}>Try again</button>}<button className="btn btn-primary flex-1" onClick={next}>{i + 1 >= list.length ? 'Finish' : 'Next'}</button></div>
      : <div className="flex gap-2">{p.tools}</div>,
  });
}
