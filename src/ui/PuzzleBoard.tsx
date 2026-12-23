// A fast puzzle board (rated puzzles, Rush, Pressure cooker): the opponent's
// last move is played first, you find the move, the reply comes automatically,
// and one wrong move fails the puzzle. Any checkmate counts as correct.
// With `coached`, a wrong move is explained and you try again (useCoachedPuzzle).
import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Board, type Arrow } from './Board';
import type { Exercise } from '../training/types';
import { tryMove } from '../chess/util';
import { playSound } from '../services/sound';
import { coachEngine } from '../engine/browser';
import { judgeTry, tryWords } from '../coach/better';
import { answerWords } from '../coach/brief';
import { buildHints } from '../coach/hints';
import { badgeFor } from './classes';
import type { Said } from './Says';

export interface PuzzleOutcome { success: boolean; timeMs: number; wrongMove?: string; /** The position the wrong move was played in. */ wrongFen?: string }
export function PuzzleBoard({ ex, onDone, theme, coords, showSolution, timeLimitMs, blind, hint = 0, bare, coached, reveal }: { ex: Exercise; onDone: (r: PuzzleOutcome) => void; theme?: string; coords?: boolean; showSolution?: boolean; timeLimitMs?: number; blind?: 0 | 1 | 2 | 3; /** 1 the idea, 2 the piece, 3 the move. */ hint?: number; /** Leave out the line saying whose move it is. */ bare?: boolean; /** Keep trying with the coach's help. `end`: the answer is on the board. */ coached?: { say: (c: Said) => void; end: (how: 'solved' | 'shown') => void }; /** Play the answer. */ reveal?: boolean }) {
  const hasLast = !!(ex.prevFen && ex.lastMove);
  const [fen, setFen] = useState(hasLast ? ex.prevFen! : ex.fen);
  const [last, setLast] = useState<[string, string] | undefined>();
  const [step, setStep] = useState(0);
  const [state, setState] = useState<'intro' | 'solve' | 'check' | 'reply' | 'done'>(hasLast ? 'intro' : 'solve');
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [hl, setHl] = useState<Record<string, 'hl-good' | 'hl-bad' | 'hl-info'>>({});
  const [left, setLeft] = useState(timeLimitMs ?? 0);
  const t0 = useRef(Date.now());
  const done = useRef(false);
  const side = new Chess(ex.fen).turn();
  // The position you are solving now (the board may show a move being checked).
  const at = useRef({ fen: ex.fen, step: 0 });
  if (state === 'solve') at.current = { fen, step };
  const token = useRef(0); // anything still running from before a new move, or after leaving, is dropped
  useEffect(() => () => { token.current++; }, []);
  const [badge, setBadge] = useState<ReturnType<typeof badgeFor> | null>(null);
  const finish = (r: PuzzleOutcome) => { if (done.current) return; done.current = true; setState('done'); onDone(r); };
  useEffect(() => {
    if (!hasLast) { t0.current = Date.now(); return; }
    const now = token.current;
    const t = setTimeout(() => { if (now !== token.current) return; setFen(ex.fen); setLast([ex.lastMove!.slice(0, 2), ex.lastMove!.slice(2, 4)]); playSound('move'); setState('solve'); t0.current = Date.now(); }, 450);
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
    const x = buildHints(fen, u)[Math.min(h, 3) - 1];
    setHl(x.highlights); setArrows(x.arrow ? [{ ...x.arrow, color: 'blue' }] : []);
    coached?.say({ headline: 'Hint.', body: x.text, mood: 'thinking', tone: 'good' });
  }, [hint]);
  // Show answer: play the rest of the solution from here.
  useEffect(() => {
    if (!reveal || state === 'done') return;
    const t = ++token.current, c = new Chess(at.current.fen);
    let k = at.current.step;
    setFen(c.fen()); setLast(undefined); setHl({}); setBadge(null); setState('done');
    const u0 = ex.solution[k];
    if (u0) setArrows([{ from: u0.slice(0, 2), to: u0.slice(2, 4), color: 'green' }]);
    if (!done.current) { done.current = true; onDone({ success: false, timeMs: Date.now() - t0.current }); }
    coached?.say({ headline: 'Here is the answer.', body: answerWords(at.current.fen, ex.solution.slice(k)), mood: 'neutral', tone: 'best', k: 'best' });
    coached?.end('shown');
    const tick = () => {
      if (t !== token.current || k >= ex.solution.length) return;
      const u = ex.solution[k++], m = tryMove(c, u);
      if (!m) return;
      setFen(c.fen()); setLast([u.slice(0, 2), u.slice(2, 4)]); setArrows([]); playSound(m.captured ? 'capture' : 'move');
      setTimeout(tick, 900);
    };
    setTimeout(tick, 1100);
  }, [reveal]);
  /** Coached: how good was that? Say it, then put the position back for another try. */
  async function judge(uci: string, san: string) {
    const t = ++token.current;
    const wrong = { success: false, timeMs: Date.now() - t0.current, wrongMove: uci, wrongFen: fen };
    setState('check');
    coached!.say({ headline: `${san}?`, body: 'Let me check.', mood: 'thinking', tone: 'good' });
    const r = await judgeTry(coachEngine, fen, ex.solution[step], uci, 14, ex.solution.slice(step)).catch(() => null);
    if (t !== token.current) return;
    if (r?.verdict === 'best') { solved(uci, `${san} works too.`); return; }
    const ok = r?.verdict === 'good';
    playSound(ok ? 'good' : 'bad');
    setBadge(badgeFor(uci.slice(2, 4), ok ? 'good' : 'mistake'));
    coached!.say({ ...(r ? tryWords(r) : { headline: `${san} is not the move.`, body: 'Try again.' }), mood: ok ? 'neutral' : 'concerned', tone: ok ? 'good' : 'mistake', k: ok ? 'good' : 'mistake' });
    if (!ok && !done.current) { done.current = true; onDone(wrong); }
    setTimeout(() => { if (t !== token.current) return; setBadge(null); setFen(fen); setLast(undefined); setState('solve'); }, 1300);
  }
  function solved(uci: string, first?: string) {
    setHl({ [uci.slice(2, 4)]: 'hl-good' }); playSound('good'); setState('done');
    const clean = !done.current;
    coached?.say({ headline: clean ? 'Correct!' : 'You found it!', body: first ?? answerWords(ex.fen, ex.solution), mood: clean ? 'cool' : 'happy', tone: 'best', k: 'best' });
    coached?.end('solved');
    finish({ success: true, timeMs: Date.now() - t0.current });
  }
  function move(uci: string) {
    if (state !== 'solve') return;
    const c = new Chess(fen);
    const mv = tryMove(c, uci);
    if (!mv) return;
    setArrows([]); setHl({});
    const want = ex.solution[step];
    const ok = uci === want || c.isCheckmate() || (!!want && want.slice(0, 4) === uci.slice(0, 4) && !want[4] && !uci[4]);
    setFen(c.fen()); setLast([uci.slice(0, 2), uci.slice(2, 4)]);
    if (!ok && coached) { void judge(uci, mv.san); return; }
    if (!ok) {
      playSound('bad');
      setHl({ [uci.slice(2, 4)]: 'hl-bad' });
      setTimeout(() => { setFen(fen); setLast(undefined); setHl({}); if (want) setArrows([{ from: want.slice(0, 2), to: want.slice(2, 4), color: 'green' }]); }, 600);
      finish({ success: false, timeMs: Date.now() - t0.current, wrongMove: uci, wrongFen: fen });
      return;
    }
    playSound(c.isCheck() ? 'check' : mv.captured ? 'capture' : 'move');
    const next = step + 1;
    if (c.isCheckmate() || next >= ex.solution.length) { solved(uci); return; }
    setState('reply');
    coached?.say({ headline: `${mv.san}, yes!`, body: 'Keep going. What now?', mood: 'happy', tone: 'best', k: 'best' });
    const t = ++token.current;
    setTimeout(() => {
      if (t !== token.current) return;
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
      <Board fen={fen} orientation={side === 'w' ? 'white' : 'black'} movable={state === 'solve' ? (side === 'w' ? 'white' : 'black') : 'none'} onMove={move} lastMove={last} arrows={arrows} highlights={hl} badge={badge ?? undefined} theme={theme} coords={coords} blind={blind} />
    </div>
  );
}
