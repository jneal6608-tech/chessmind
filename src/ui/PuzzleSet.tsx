// A short set of puzzles with a clear end: lesson challenges and opening
// puzzles. Returns the board and the panel parts, so it fits any screen.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Exercise } from '../training/types';
import type { AppData } from '../services/data';
import { PuzzleBoard, type PuzzleOutcome } from './PuzzleBoard';
import { MiniBoard } from './MiniBoard';
import { CoachSays } from './Coach';
import { Explained } from './Explained';
import { Spinner } from './common';
import { Icon } from './Icon';
import { THEME_LABEL } from '../training/themes';
import { THEME_GUIDE } from '../data/themeGuides';
import { recordAttempt } from '../training/record';
import { PuzzleLesson } from './PuzzleLesson';
import { levelFor } from '../coach/explain';

export interface SetParts { board: ReactNode; body: ReactNode; footer: ReactNode }
export function PuzzleSet({ load, data, mode, onEnd, children }: { load: () => Promise<Exercise[]>; data: AppData; mode: string; onEnd: (right: number, total: number) => void; children: (p: SetParts) => ReactNode }) {
  const [list, setList] = useState<Exercise[] | null>(null);
  const [i, setI] = useState(0);
  const [marks, setMarks] = useState<boolean[]>([]);
  const [res, setRes] = useState<PuzzleOutcome | null>(null);
  const [hint, setHint] = useState(0);
  const [again, setAgain] = useState(0);
  const loader = useRef(load);
  useEffect(() => { let live = true; loader.current().then((l) => { if (live) setList(l); }).catch(() => { if (live) setList([]); }); return () => { live = false; }; }, []);
  const S = { theme: data.settings.boardTheme, coords: data.settings.showCoords };
  const empty = <MiniBoard theme={S.theme} coords={false} />;
  if (!list) return children({ board: empty, body: <p className="flex items-center gap-2 text-sm"><Spinner /> Choosing challenges at your level…</p>, footer: null });
  if (!list.length) return children({ board: empty, body: <p className="text-sm">These challenges need a connection the first time you open them.</p>, footer: <button className="btn w-full" onClick={() => onEnd(0, 0)}>Continue without them</button> });
  const ex = list[i], side = ex.fen.split(' ')[1];
  async function done(r: PuzzleOutcome) {
    const ok = r.success && hint === 0;
    setRes(r); setMarks((m) => [...m, ok]);
    await recordAttempt(ex, { success: r.success, timeMs: r.timeMs, hints: hint, mode });
  }
  function next() {
    if (i + 1 >= list!.length) { onEnd(marks.filter(Boolean).length, list!.length); return; }
    setI(i + 1); setRes(null); setHint(0); setAgain(0);
  }
  return children({
    board: <PuzzleBoard key={ex.id + again} ex={ex} bare hint={hint} onDone={again ? () => undefined : done} theme={S.theme} coords={S.coords} />,
    body: (
      <>
        <div className="mb-3 flex gap-1.5">{list.map((e, k) => <span key={e.id} className={`h-2 flex-1 rounded-full ${k < marks.length ? (marks[k] ? 'bg-good' : 'bg-blunder') : k === i ? 'bg-ink-100' : 'bg-ink-600'}`} />)}</div>
        <div className={`mb-3 flex items-center gap-3 rounded-lg p-3 ${res ? (res.success ? 'bg-brass-600/30' : 'bg-blunder/20') : 'bg-ink-900'}`}>
          {res ? <Icon name={res.success ? 'check' : 'cross'} size={30} /> : <span className={`h-7 w-7 rounded ring-2 ${side === 'b' ? 'bg-ink-950 ring-ink-500' : 'bg-white ring-white'}`} />}
          <span className="flex-1 font-extrabold">{res ? (res.success ? 'Correct!' : 'Incorrect') : `${side === 'w' ? 'White' : 'Black'} to move`}</span><span className="text-xs text-ink-300 tabular-nums">{ex.rating}</span>
        </div>
        {res ? <PuzzleLesson key={ex.id} ex={ex} res={res} level={levelFor(data.strength.rating, data.settings.coachLevel)} />
          : <CoachSays mood="thinking">{hint ? <Explained text={THEME_GUIDE[ex.theme]?.ask[0] ?? 'Look at checks, captures and threats.'} /> : `Challenge ${i + 1} of ${list.length}${mode === 'lesson' && THEME_LABEL[ex.theme] ? `: ${THEME_LABEL[ex.theme].toLowerCase()}` : ''}.`}</CoachSays>}
      </>
    ),
    footer: res ? <div className="flex gap-2">{!res.success && <button className="btn flex-1" onClick={() => setAgain((n) => n + 1)}>Try again</button>}<button className="btn btn-primary flex-1" onClick={next}>{i + 1 >= list.length ? 'Finish' : 'Next'}</button></div>
      : <button className="btn w-full" disabled={hint >= 2} onClick={() => setHint(hint + 1)}><Icon name="bulb" size={20} />{hint ? 'Show the move' : 'Hint'}</button>,
  });
}
