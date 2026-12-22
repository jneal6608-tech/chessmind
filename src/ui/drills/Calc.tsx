// Calculation drills: visualise the line (the board stays still), count the
// exchange, the thinking-process trainer, and blindfold puzzles.
import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../Board';
import { Icon } from '../Icon';
import { Segmented, Spinner } from '../common';
import { CoachSays } from '../Coach';
import { Explained } from '../Explained';
import { DrillShell, DrillLayout, Choice, useDrill } from './common';
import { visualizeDrill, exchangeDrill, gainWords, rng, pickOne } from '../../training/drills';
import { sameMove, numbered, sanToWords } from '../../chess/language';
import { tryMove } from '../../chess/util';
import { coachEngine } from '../../engine/browser';
import { scoreOf, winPct } from '../../engine/uci';
import { PuzzleBoard } from '../PuzzleBoard';
import { BANK } from '../../training/bank';
import { kv } from '../../store/db';
import type { Exercise } from '../../training/types';

export function VisualizeDrills({ theme, horizon }: { theme: string; horizon: number | null }) {
  const [kind, setKind] = useState<'visualize' | 'count'>('visualize');
  const [depth, setDepth] = useState<1 | 2>(horizon !== null && horizon >= 2 ? 2 : 1);
  const d = useDrill(kind === 'visualize' ? 'calc_visualize' : 'calc_count');
  return (
    <DrillShell title="Calculation" icon="calc" kinds={[{ value: 'visualize', label: 'See the line' }, { value: 'count', label: 'Count the captures' }]} kind={kind} onKind={(k) => setKind(k as 'visualize' | 'count')} marks={d.marks}
      extra={kind === 'visualize' ? <Segmented value={String(depth) as '1' | '2'} onChange={(v) => setDepth(Number(v) as 1 | 2)} options={[{ value: '1', label: '1 move ahead' }, { value: '2', label: '2 moves ahead' }]} /> : undefined} intro={kind === 'visualize'
      ? <>The board does <b>not</b> move. The first moves of the line are written below: play them in your head, then type the next move as if they had been played. {horizon !== null ? `Your calculation horizon from your games: ${horizon} move${horizon === 1 ? '' : 's'}. Train one step beyond it.` : ''}</>
      : 'A capture is shown. Count every recapture to the end: who comes out ahead?'}>
      {kind === 'visualize' ? <Visualize theme={theme} depth={depth} rec={d.record} /> : <Count theme={theme} rec={d.record} />}
    </DrillShell>
  );
}
type Rec = (ok: boolean, rating: number) => Promise<void>;

function Visualize({ theme, depth, rec }: { theme: string; depth: 1 | 2; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const d = useMemo(() => visualizeDrill(depth, seed), [depth, seed]);
  const [res, setRes] = useState<null | { ok: boolean; san: string }>(null);
  const [txt, setTxt] = useState('');
  useEffect(() => { setRes(null); setTxt(''); }, [d]);
  if (!d) return null;
  const side = d.ex.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const answer = (uci: string | null, typed?: string) => {
    if (res) return;
    const ok = uci ? uci === d.answer : !!typed && sameMove(d.fenEnd, typed, d.answer);
    setRes({ ok, san: d.answerSan });
    void rec(ok, d.rating);
  };
  return (
    <DrillLayout board={<Board fen={res ? d.fenEnd : d.ex.fen} orientation={side} movable="none" theme={theme} arrows={res ? [{ from: d.answer.slice(0, 2), to: d.answer.slice(2, 4), color: 'green' }] : []} />}
      side={<div>
        <div className="label">From the position on the board</div>
        <p className="mt-1 text-xl font-extrabold">{numbered(d.shown, side === 'white' ? 'w' : 'b', Number(d.ex.fen.split(' ')[5]) || 1)}</p>
        <p className="mt-1 text-xs text-ink-400">{d.shown.map((s) => sanToWords(s)).join(', ')}</p>
        <p className="mt-3 font-semibold">Now find the best move for {side === 'white' ? 'White' : 'Black'}.</p>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); answer(null, txt); }}>
          <input className="input" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Type the move (e.g. Qxf7#)" autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={!!res} />
          <button className="btn btn-primary" disabled={!!res}>Answer</button>
        </form>
        {res && <><p className={`mt-2 text-sm font-semibold ${res.ok ? 'text-good' : 'text-mistake'}`}>{res.ok ? 'Correct! You saw it to the end.' : `The move was ${res.san}.`} The board now shows the position after the line.</p>
          <p className="mt-1 text-xs text-ink-300"><Explained text={d.ex.explanation} /></p>
          <button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>}
      </div>} />
  );
}

function Count({ theme, rec }: { theme: string; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const d = useMemo(() => exchangeDrill(seed), [seed]);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [d]);
  if (!d) return null;
  const answer = d.gain > 0 ? 'Wins material' : d.gain < 0 ? 'Loses material' : 'Even trade';
  return (
    <DrillLayout board={<Board fen={d.fen} orientation={d.fen.split(' ')[1] === 'w' ? 'white' : 'black'} movable="none" theme={theme} arrows={[{ from: d.uci.slice(0, 2), to: d.uci.slice(2, 4), color: 'yellow' }]} />}
      side={<div>
        <p className="font-semibold">{d.san}: after all the captures on {d.uci.slice(2, 4)} and the best defence, the side that starts:</p>
        <div className="mt-2"><Choice options={['Wins material', 'Even trade', 'Loses material']} answer={answer} picked={picked} onPick={(o) => { setPicked(o); void rec(o === answer, d.rating); }} /></div>
        {picked && <><p className="mt-2 text-sm text-ink-300">{gainWords(d.gain)} (pawn = 1, knight/bishop = 3, rook = 5, queen = 9).</p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>}
      </div>} />
  );
}

// ---------------------------------------------------------------- Thinking trainer
/** List candidates, predict the reply, then see how your thinking compares with the engine's. */
export function ThinkingTrainer({ theme }: { theme: string }) {
  const d = useDrill('think');
  const [seed, setSeed] = useState(Date.now());
  const ex = useMemo(() => { const r = rng(seed); return pickOne(BANK.filter((e) => e.source === 'bank' && e.solution.length >= 1 && e.goal === 'best'), r); }, [seed]);
  const [cands, setCands] = useState<string[]>([]);
  const [phase, setPhase] = useState<'cands' | 'reply' | 'checking' | 'done'>('cands');
  const [reply, setReply] = useState<string | null>(null);
  const [result, setResult] = useState<{ best: string; bestSan: string; top: { uci: string; san: string; cp: number }[]; bestReply?: string; bestReplySan?: string; choice: string } | null>(null);
  useEffect(() => { setCands([]); setPhase('cands'); setReply(null); setResult(null); }, [ex]);
  const side = ex.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const sanOf = (fen: string, u: string) => { const c = new Chess(fen); return tryMove(c, u)?.san ?? u; };
  const choice = cands[cands.length - 1];
  const afterChoice = useMemo(() => { if (!choice) return ex.fen; const c = new Chess(ex.fen); tryMove(c, choice); return c.fen(); }, [choice, ex]);
  async function check(rep: string) {
    setReply(rep); setPhase('checking');
    try {
      const r = await coachEngine.analyze(ex.fen, { depth: 14, multipv: 4 });
      const top = r.lines.filter(Boolean).map((l) => ({ uci: l.pv[0], san: sanOf(ex.fen, l.pv[0]), cp: scoreOf(l) }));
      const rr = await coachEngine.analyze(afterChoice, { depth: 12 });
      const br = rr.lines[0]?.pv[0];
      setResult({ best: top[0].uci, bestSan: top[0].san, top, bestReply: br, bestReplySan: br ? sanOf(afterChoice, br) : undefined, choice });
      const foundBest = cands.includes(top[0].uci) || cands.some((c) => { const t = top.find((x) => x.uci === c); return t && winPct(top[0].cp) - winPct(t.cp) < 4; });
      const predicted = rep === br;
      void d.record(foundBest && predicted, ex.rating + 150);
    } catch { /* engine busy */ }
    setPhase('done');
  }
  return (
    <DrillShell title="Thinking trainer" icon="brain" marks={d.marks} intro="How strong players think: list your candidate moves first (up to 3), pick one, then predict your opponent's best answer. The coach checks the process, not just the move.">
      <DrillLayout board={<Board fen={phase === 'reply' ? afterChoice : ex.fen} orientation={side} movable={phase === 'cands' && cands.length < 3 ? side : phase === 'reply' ? (side === 'white' ? 'black' : 'white') : 'none'}
        onMove={(u) => { if (phase === 'cands') { if (!cands.includes(u)) setCands([...cands, u]); } else if (phase === 'reply') void check(u); }}
        arrows={phase === 'cands' || phase === 'checking' || phase === 'done' ? cands.map((c, i) => ({ from: c.slice(0, 2), to: c.slice(2, 4), color: (i === cands.length - 1 ? 'blue' : 'yellow') as 'blue' | 'yellow' })) : []} theme={theme} />}
        side={<div>
          {phase === 'cands' && <><p className="font-semibold">Step 1: your candidate moves ({cands.length}/3)</p><p className="mt-1 text-xs text-ink-400">Play each one on the board; checks, captures and threats first. The last one you enter is your choice.</p>
            <div className="mt-2 flex flex-wrap gap-1">{cands.map((c) => <span key={c} className="chip">{sanOf(ex.fen, c)}</span>)}</div>
            <div className="mt-3 flex gap-2"><button className="btn btn-primary" disabled={!cands.length} onClick={() => setPhase('reply')}>{choice ? `Done, I choose ${sanOf(ex.fen, choice)}` : "Play a move first"}</button>{cands.length > 0 && <button className="btn btn-ghost" onClick={() => setCands(cands.slice(0, -1))}>Undo</button>}</div></>}
          {phase === 'reply' && <><p className="font-semibold">Step 2: after {sanOf(ex.fen, choice)}, what is your opponent's best reply?</p><p className="mt-1 text-xs text-ink-400">Play it for them on the board.</p></>}
          {phase === 'checking' && <p className="text-sm flex items-center gap-2"><Spinner /> Checking your thinking</p>}
          {phase === 'done' && result && (() => {
            const inCands = cands.some((c) => { const t = result.top.find((x) => x.uci === c); return t && winPct(result.top[0].cp) - winPct(t.cp) < 4; });
            const chosen = result.top.find((x) => x.uci === result.choice);
            return <div className="space-y-2 text-sm">
              <p className="flex gap-2"><Icon name={inCands ? 'check' : 'cross'} size={18} /> <span className="flex-1">Candidates: {inCands ? 'the best move was on your list.' : `the best move ${result.bestSan} was not on your list.`}</span></p>
              <p className="flex gap-2"><Icon name={chosen && winPct(result.top[0].cp) - winPct(chosen.cp) < 4 ? 'check' : 'cross'} size={18} /> <span className="flex-1">Your choice {sanOf(ex.fen, result.choice)} {chosen ? (winPct(result.top[0].cp) - winPct(chosen.cp) < 4 ? 'is as good as the best.' : 'is playable but weaker than the best.') : 'is not among the engine\'s top moves.'}</span></p>
              <p className="flex gap-2"><Icon name={reply === result.bestReply ? 'check' : 'cross'} size={18} /> <span className="flex-1">Their reply: {reply === result.bestReply ? 'you predicted it.' : `their best answer was ${result.bestReplySan}.`}</span></p>
              <p className="text-xs text-ink-400">Engine's top moves: {result.top.map((t) => t.san).join(', ')}</p>
              <button className="btn btn-primary w-full" onClick={() => setSeed(Date.now())}>Next position</button>
            </div>;
          })()}
        </div>} />
    </DrillShell>
  );
}

// ---------------------------------------------------------------- Blindfold ladder
const LADDER = [
  { level: 1, blind: 1 as const, label: 'Ghost pieces', maxRating: 1100 },
  { level: 2, blind: 1 as const, label: 'Ghost pieces, harder', maxRating: 1500 },
  { level: 3, blind: 2 as const, label: 'Kings only', maxRating: 1100 },
  { level: 4, blind: 2 as const, label: 'Kings only, harder', maxRating: 1500 },
  { level: 5, blind: 3 as const, label: 'No pieces', maxRating: 1200 },
  { level: 6, blind: 3 as const, label: 'No pieces, harder', maxRating: 1700 },
];
export function BlindfoldLadder({ theme }: { theme: string }) {
  const d = useDrill('vis_memory');
  const [lv, setLv] = useState(1);
  const [run, setRun] = useState(0);
  const [seed, setSeed] = useState(Date.now());
  const [peek, setPeek] = useState(true);
  const [res, setRes] = useState<null | boolean>(null);
  useEffect(() => { kv.get<number>('blindLevel').then((x) => setLv(x ?? 1)); }, []);
  const L = LADDER[lv - 1];
  const ex = useMemo<Exercise>(() => { const r = rng(seed); return pickOne(BANK.filter((e) => e.source === 'bank' && e.solution.length >= 1 && e.goal === 'best' && e.rating <= L.maxRating && e.rating >= L.maxRating - 500), r); }, [seed, lv]);
  useEffect(() => { setPeek(true); setRes(null); const t = setTimeout(() => setPeek(false), 5000); return () => clearTimeout(t); }, [ex]);
  return (
    <DrillShell title="Blindfold ladder" icon="blind" marks={d.marks} intro="See the position for 5 seconds, then the pieces fade. Solve it from memory. Three in a row moves you up the ladder.">
      <DrillLayout board={<PuzzleBoard key={ex.id + seed} ex={ex} theme={theme} blind={peek ? 0 : L.blind} onDone={(o) => {
        setRes(o.success); void d.record(o.success, ex.rating + L.blind * 200);
        const n = o.success ? run + 1 : 0; setRun(n);
        if (n >= 3 && lv < LADDER.length) { setLv(lv + 1); setRun(0); void kv.set('blindLevel', lv + 1); }
        if (!o.success && lv > 1 && run === 0) { /* stay: no drop on one miss */ }
      }} />}
        side={<div>
          <div className="label">Level {lv}: {L.label}</div>
          <div className="mt-1 flex gap-1">{LADDER.map((x) => <span key={x.level} className={`h-2 flex-1 rounded-full ${x.level <= lv ? 'bg-brass-400' : 'bg-ink-700'}`} />)}</div>
          <p className="mt-2 text-sm">{peek ? 'Memorise it.' : 'Find the best move.'} Streak: {run}/3</p>
          <button className="btn btn-sm mt-2" onPointerDown={() => setPeek(true)} onPointerUp={() => setPeek(false)} onPointerLeave={() => setPeek(false)}>Hold to peek</button>
          {res !== null && <><p className={`mt-2 text-sm font-semibold ${res ? 'text-good' : 'text-mistake'}`}>{res ? 'Solved blind!' : 'Missed it.'} <Explained text={ex.explanation} /></p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>}
          <p className="mt-3 text-xs text-ink-400">You can also play whole games blindfold: in Play, under Settings.</p>
        </div>} />
    </DrillShell>
  );
}
export { CoachSays };
