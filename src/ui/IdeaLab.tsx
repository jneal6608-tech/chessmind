import { Explained } from './Explained';
import { WhyBetter } from './WhyBetter';
// "What if I play this?" The player tries a move, Stockfish answers, and the
// coach explains in plain words why it works or fails. Repeat as often as you like.
import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { Board, type Arrow } from './Board';
import { BoardLayout, Panel, More, Spinner } from './common';
import { Stepper } from './Stepper';
import { Icon } from './Icon';
import { CoachSays } from './Coach';
import { coachEngine } from '../engine/browser';
import { EngineCancelled } from '../engine/uci';
import { tryIdea, type Verdict, type Step } from '../coach/teach';
import { answer } from '../coach/assistant';
import type { CoachLevel } from '../coach/explain';
import { sanOf } from '../chess/util';

interface Entry { kind: 'try'; verdict: Verdict; san: string }
interface QA { kind: 'qa'; q: string; a: string; more?: string }

export function IdeaLab({ fen, level, intro, theme, coords = true, onClose }: { fen: string; level: CoachLevel; intro?: string; theme?: string; coords?: boolean; onClose?: () => void }) {
  const me = new Chess(fen).turn();
  const [boardFen, setBoardFen] = useState(fen);
  const [last, setLast] = useState<[string, string] | undefined>();
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<(Entry | QA)[]>([]);
  const [show, setShow] = useState<{ steps: Step[]; i: number } | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => { setBoardFen(fen); setLog([]); setShow(null); setArrows([]); setLast(undefined); }, [fen]);

  async function onMove(uci: string) {
    if (busy) return;
    setBusy(true);
    const c = new Chess(fen); c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as 'q' | undefined });
    setBoardFen(c.fen()); setLast([uci.slice(0, 2), uci.slice(2, 4)]); setArrows([]); setShow(null);
    try {
      const v = await tryIdea(coachEngine, fen, uci, level);
      setLog((l) => [...l, { kind: 'try', verdict: v, san: sanOf(fen, uci) }]);
      // Show their answer straight away
      const reply = v.story[1];
      if (reply) setArrows([{ from: reply.uci.slice(0, 2), to: reply.uci.slice(2, 4), color: v.ok ? 'blue' : 'red' }]);
    } catch (e) {
      if (!(e instanceof EngineCancelled)) setLog((l) => [...l, { kind: 'qa', q: 'Error', a: (e as Error).message }]);
    } finally { setBusy(false); }
  }
  function play(steps: Step[], i: number) {
    setShow({ steps, i });
    const s = steps[i];
    setBoardFen(s.fenAfter); setLast([s.uci.slice(0, 2), s.uci.slice(2, 4)]);
    const next = steps[i + 1];
    setArrows(next ? [{ from: next.uci.slice(0, 2), to: next.uci.slice(2, 4), color: 'yellow' }] : []);
  }
  function reset() { setBoardFen(fen); setLast(undefined); setArrows([]); setShow(null); }
  async function ask(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true); setQ('');
    try { const r = await answer(coachEngine, show ? show.steps[show.i].fenAfter : fen, text, level); setLog((l) => [...l, { kind: 'qa', q: text, a: r.text, more: r.more }]); }
    finally { setBusy(false); }
  }
  const atStart = boardFen === fen;
  const latest = [...log].reverse().find((e): e is Entry => e.kind === 'try')?.verdict;
  return (
    <BoardLayout
      coach={busy ? <CoachSays size={48} mood="thinking" text="Let me check that." /> : latest ? <CoachSays size={48} mood={latest.ok ? 'happy' : 'concerned'}><b>{latest.headline}</b> <Explained text={latest.reason} /></CoachSays> : <CoachSays size={48} text={intro ?? "Play any move and I'll show you what happens."} />}
      board={<Board fen={boardFen} orientation={me === 'w' ? 'white' : 'black'} movable={atStart && !busy ? (me === 'w' ? 'white' : 'black') : 'none'} onMove={onMove} lastMove={last} arrows={arrows} theme={theme} coords={coords} />}
      panel={
        <Panel title="Try your own idea" icon="bulb" back={onClose}
          footer={<div className="space-y-2">
            {show && <Stepper at={show.i} max={show.steps.length - 1} onGo={(n) => play(show.steps, n)} />}
            {!atStart && <button className="btn btn-sm w-full" onClick={reset}>Back to the position</button>}
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
              <input className="input" placeholder={show ? 'Ask about this position' : 'Ask: what is the threat?'} aria-label="Ask a question" value={q} onChange={(e) => setQ(e.target.value)} />
              <button className="btn" disabled={busy || !q.trim()}>Ask</button>
            </form>
          </div>}>
          <div className="space-y-3">
          {log.map((e, i) => e.kind === 'qa' ? (
            <div key={i} className="text-sm"><div className="text-brass-300 font-semibold">You asked: {e.q}</div><p className="mt-1 text-ink-200 leading-relaxed whitespace-pre-wrap"><Explained text={e.a} /></p>{e.more && <More className="mt-1"><p className="whitespace-pre-wrap text-ink-300"><Explained text={e.more} /></p></More>}</div>
          ) : (
            <div key={i} className={`rounded-lg bg-ink-900 p-3 text-sm`}>
              <div className={`flex items-center gap-2 font-extrabold ${e.verdict.ok ? 'text-good' : 'text-blunder'}`}><Icon name={e.verdict.ok ? 'check' : 'cross'} size={22} />{e.verdict.headline}</div>
              <div className="mt-1 label">What happens</div>
              <ol className="mt-1 space-y-1">
                {e.verdict.story.map((s, j) => (
                  <li key={j} role="button" tabIndex={0} className={`cursor-pointer text-left hover:text-brass-300 ${show?.steps === e.verdict.story && show.i === j ? 'text-brass-300' : 'text-ink-200'}`} onClick={() => play(e.verdict.story, j)}>
                    <span className="text-xs text-ink-400 mr-1">{j + 1}.</span><Explained text={s.text} /></li>
                ))}
              </ol>
              <p className="mt-2 text-ink-300">Result: <b className="text-ink-100">{e.verdict.result}</b>.</p>
              <More className="mt-1" label="Compare with the best move">
              {e.verdict.compare && <WhyBetter c={e.verdict.compare} className="mt-2" />}
              {e.verdict.better && (
                <div className="mt-3 border-t border-ink-700 pt-2">
                  <div className="label">Better: {e.verdict.better.san}</div>
                  <ol className="mt-1 space-y-1">
                    {e.verdict.better.story.map((s, j) => (
                      <li key={j} role="button" tabIndex={0} className={`cursor-pointer text-left hover:text-brass-300 ${show?.steps === e.verdict.better!.story && show.i === j ? 'text-brass-300' : 'text-ink-300'}`} onClick={() => play(e.verdict.better!.story, j)}>
                        <span className="text-xs text-ink-500 mr-1">{j + 1}.</span><Explained text={s.text} /></li>
                    ))}
                  </ol>
                  <p className="mt-1 text-ink-300">Result: <b className="text-ink-100">{e.verdict.better.result}</b>.</p>
                </div>
              )}
              </More>
              <div className="mt-2 flex gap-2">
                <button className="btn btn-sm" onClick={() => play(e.verdict.story, 0)}>Show me on the board</button>
                <button className="btn btn-sm" onClick={reset}>Try another move</button>
              </div>
            </div>
          ))}
          {busy && <Spinner />}
          </div>
        </Panel>
      } />
  );
}
