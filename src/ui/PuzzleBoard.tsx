// A fast puzzle board (rated puzzles, Rush, Pressure cooker): the opponent's
// last move is played first, you find the move, the reply comes automatically,
// and one wrong move fails the puzzle. Any checkmate counts as correct.
import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Board, type Arrow } from './Board';
import type { Exercise } from '../training/types';
import { tryMove } from '../chess/util';
import { playSound } from '../services/sound';

export interface PuzzleOutcome { success: boolean; timeMs: number; wrongMove?: string; /** The position the wrong move was played in. */ wrongFen?: string }
export function PuzzleBoard({ ex, onDone, theme, coords, showSolution, timeLimitMs, blind, hint = 0, bare }: { ex: Exercise; onDone: (r: PuzzleOutcome) => void; theme?: string; coords?: boolean; showSolution?: boolean; timeLimitMs?: number; blind?: 0 | 1 | 2 | 3; /** 1 marks the piece to move, 2 shows the move. */ hint?: number; /** Leave out the line saying whose move it is. */ bare?: boolean }) {
  const hasLast = !!(ex.prevFen && ex.lastMove);
  const [fen, setFen] = useState(hasLast ? ex.prevFen! : ex.fen);
  const [last, setLast] = useState<[string, string] | undefined>();
  const [step, setStep] = useState(0);
  const [state, setState] = useState<'intro' | 'solve' | 'reply' | 'done'>(hasLast ? 'intro' : 'solve');
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [hl, setHl] = useState<Record<string, 'hl-good' | 'hl-bad' | 'hl-info'>>({});
  const [left, setLeft] = useState(timeLimitMs ?? 0);
  const t0 = useRef(Date.now());
  const done = useRef(false);
  const side = new Chess(ex.fen).turn();
  const finish = (r: PuzzleOutcome) => { if (done.current) return; done.current = true; setState('done'); onDone(r); };
  useEffect(() => {
    if (!hasLast) { t0.current = Date.now(); return; }
    const t = setTimeout(() => { setFen(ex.fen); setLast([ex.lastMove!.slice(0, 2), ex.lastMove!.slice(2, 4)]); playSound('move'); setState('solve'); t0.current = Date.now(); }, 450);
    return () => clearTimeout(t);
  }, [ex.id]);
  useEffect(() => {
    if (!timeLimitMs || state === 'done') return;
    const t = setInterval(() => {
      const l = timeLimitMs - (Date.now() - t0.current);
      setLeft(l);
      if (l <= 0) { playSound('bad'); finish({ success: false, timeMs: timeLimitMs }); }
    }, 100);
    return () => clearInterval(t);
  }, [ex.id, state === 'done', timeLimitMs]);
  useEffect(() => {
    if (showSolution && state === 'done') {
      const u = ex.solution[step];
      if (u) setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'green' }]);
    }
  }, [showSolution, state]);
  // Hints apply to the move you are on now; the next move starts fresh.
  const hintAt = useRef(0);
  useEffect(() => { hintAt.current = hint; }, [step]);
  useEffect(() => {
    const u = ex.solution[step], h = hint - hintAt.current;
    if (h <= 0 || !u || state !== 'solve') return;
    if (h === 1) setHl({ [u.slice(0, 2)]: 'hl-info' });
    else setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'blue' }]);
  }, [hint]);
  function move(uci: string) {
    if (state !== 'solve') return;
    const c = new Chess(fen);
    const mv = tryMove(c, uci);
    if (!mv) return;
    setArrows([]); setHl({});
    const want = ex.solution[step];
    const ok = uci === want || c.isCheckmate() || (!!want && want.slice(0, 4) === uci.slice(0, 4) && !want[4] && !uci[4]);
    setFen(c.fen()); setLast([uci.slice(0, 2), uci.slice(2, 4)]);
    if (!ok) {
      playSound('bad');
      setHl({ [uci.slice(2, 4)]: 'hl-bad' });
      setTimeout(() => { setFen(fen); setLast(undefined); setHl({}); if (want) setArrows([{ from: want.slice(0, 2), to: want.slice(2, 4), color: 'green' }]); }, 600);
      finish({ success: false, timeMs: Date.now() - t0.current, wrongMove: uci, wrongFen: fen });
      return;
    }
    playSound(c.isCheck() ? 'check' : mv.captured ? 'capture' : 'move');
    const next = step + 1;
    if (c.isCheckmate() || next >= ex.solution.length) { setHl({ [uci.slice(2, 4)]: 'hl-good' }); playSound('good'); finish({ success: true, timeMs: Date.now() - t0.current }); return; }
    setState('reply');
    setTimeout(() => {
      const r = ex.solution[next];
      const c2 = new Chess(c.fen());
      const m2 = tryMove(c2, r);
      if (m2) { setFen(c2.fen()); setLast([r.slice(0, 2), r.slice(2, 4)]); playSound(m2.captured ? 'capture' : 'move'); }
      setStep(next + 1);
      setState('solve');
    }, 380);
  }
  return (
    <div>
      {!bare && <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-ink-300"><span className={`h-3 w-3 rounded-full ring-1 ring-ink-500 ${side === 'w' ? 'bg-ink-100' : 'bg-ink-950'}`} />{state === 'intro' ? 'Opponent is moving…' : state === 'done' ? '' : `${side === 'w' ? 'White' : 'Black'} to move`}</div>}
      {timeLimitMs ? <div className="mb-2 h-1.5 rounded-full bg-ink-700 overflow-hidden"><div className={`h-full ${left < 5000 ? 'bg-blunder' : 'bg-brass-400'} transition-[width] duration-100`} style={{ width: `${Math.max(0, (left / timeLimitMs) * 100)}%` }} /></div> : null}
      <Board fen={fen} orientation={side === 'w' ? 'white' : 'black'} movable={state === 'solve' ? (side === 'w' ? 'white' : 'black') : 'none'} onMove={move} lastMove={last} arrows={arrows} highlights={hl} theme={theme} coords={coords} blind={blind} />
    </div>
  );
}
