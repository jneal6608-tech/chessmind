// One way of solving a puzzle with the coach, used by rated puzzles, the daily
// puzzle, lesson challenges and opening puzzles: a sound move that is not the
// best gets "there is a better move" and another try; a real miss is recorded
// once, but you keep trying until you find the answer or ask to see it.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Exercise } from '../training/types';
import type { AppData } from '../services/data';
import { levelFor } from '../coach/explain';
import { PuzzleBoard, type PuzzleOutcome } from './PuzzleBoard';
import { PuzzleLesson } from './PuzzleLesson';
import { Says, SideMark, sideName, type Said } from './Says';
import { More } from './common';
import { Icon } from './Icon';

export type Solved = PuzzleOutcome & { hints: number };
export interface CoachedPuzzle {
  board: ReactNode; coach: ReactNode;
  /** The recorded result: your first real try. */ res: Solved | null;
  /** The answer is on the board (found or shown). */ ended: boolean;
  /** Hint and Show answer while solving. */ tools: ReactNode;
  /** The longer explanation, once it can't spoil anything. */ more: ReactNode;
  again: () => void;
}
export function useCoachedPuzzle({ ex, data, body = 'Find the best move.', onResult, weak }: { ex: Exercise | null; data: AppData; body?: string; onResult: (r: Solved) => void; weak?: string }): CoachedPuzzle {
  const [run, setRun] = useState(0); // "try again" changes nothing in your ratings
  const [res, setRes] = useState<Solved | null>(null);
  const [end, setEnd] = useState<'solved' | 'shown' | null>(null);
  const [hint, setHint] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const recorded = useRef(false), hints = useRef(0);
  const [id, setId] = useState(ex?.id);
  if (ex?.id !== id) { setId(ex?.id); setRes(null); setEnd(null); setHint(0); setReveal(false); setSaid(null); setRun(0); }
  useEffect(() => { recorded.current = false; hints.current = 0; }, [ex?.id]);
  function result(r: PuzzleOutcome) {
    if (recorded.current) return;
    recorded.current = true;
    const s = { ...r, hints: hints.current };
    setRes(s); onResult(s);
  }
  const giveHint = () => { hints.current++; setHint((h) => h + 1); };
  return {
    res, ended: !!end,
    board: ex && <PuzzleBoard key={`${ex.id}-${run}`} ex={ex} bare hint={hint} reveal={reveal} onDone={result} coached={{ say: setSaid, end: setEnd }} theme={data.settings.boardTheme} coords={data.settings.showCoords} />,
    coach: ex && <Says c={said ?? { headline: `${sideName(ex.fen)} to move.`, body, mood: 'thinking', tone: 'good' }} mark={said ? undefined : <SideMark side={ex.fen.split(' ')[1]} />} voice={!!said && data.settings.voice} />,
    tools: <>
      <button className="btn flex-1" disabled={!ex || hint >= 3} onClick={giveHint}><Icon name="bulb" size={20} />{hint >= 2 ? 'Show the move' : 'Hint'}</button>
      <button className="btn flex-1 whitespace-nowrap" disabled={!ex} onClick={() => setReveal(true)}>Show answer</button>
    </>,
    more: ex && res && end && <More key={ex.id} label="Why it works"><PuzzleLesson ex={ex} res={res} level={levelFor(data.strength.rating, data.settings.coachLevel)} weak={weak} /></More>,
    again: () => { setRun((n) => n + 1); setEnd(null); setHint(0); setReveal(false); setSaid(null); },
  };
}
