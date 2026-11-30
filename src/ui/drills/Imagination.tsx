// Imagination: seeing what you normally would not look at.
//  - Brilliant hunt: the answer is a quiet move, a sacrifice, a retreat or an underpromotion.
//  - Candidate storm: list as many serious moves as you can in 60 seconds.
//  - What do they want?: find your opponent's idea first (as if they could move twice), then stop it.
//  - Target first: the goal is named; find the way there.
//  - Hidden resources: save a position that looks lost.
//  - Sacrifice or not?: decide if the sacrifice works before you see the line.
//  - Dream setup: pick the piece to improve and where it belongs; compare with the engine's plan.
import { useEffect, useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Board } from '../Board';
import { MiniBoard } from '../MiniBoard';
import { Card, Segmented, Spinner } from '../common';
import { Explained } from '../Explained';
import { DrillShell, DrillLayout, Choice, useDrill } from './common';
import { PuzzleBoard } from '../PuzzleBoard';
import { brilliantHunt, HUNT_TEXT, threatPuzzles, targetOf, rng, pickOne } from '../../training/drills';
import { BANK } from '../../training/bank';
import { coachEngine } from '../../engine/browser';
import { scoreOf, winPct } from '../../engine/uci';
import { nullMoveFen, tryMove, PIECE_NAME, VAL } from '../../chess/util';
import { go } from '../../services/router';
import type { Exercise } from '../../training/types';

type Kind = 'hunt' | 'storm' | 'want' | 'target' | 'hidden' | 'sac' | 'dream';
const KINDS: { value: Kind; label: string; text: string }[] = [
  { value: 'hunt', label: 'Brilliant hunt', text: 'Every answer here is a move people overlook: quiet, backwards, a sacrifice or an underpromotion. Look at ALL your moves, not only the natural ones.' },
  { value: 'storm', label: 'Candidate storm', text: 'Play as many serious candidate moves as you can in 60 seconds. You score for every one of the engine\'s top 5 you found. Breadth first, then depth.' },
  { value: 'want', label: 'What do they want?', text: 'Step 1: imagine your opponent could move again: play their idea for them. Step 2: find your move that deals with it. This is prophylaxis, the defender\'s imagination.' },
  { value: 'target', label: 'Target first', text: 'I name the target. Work backwards from it: which squares, lines and forcing moves get you there?' },
  { value: 'hidden', label: 'Hidden resources', text: 'Your position looks bad. Somewhere there is a saving move: find it.' },
  { value: 'sac', label: 'Sacrifice or not?', text: 'A sacrifice is on the board. Decide whether it works before you see the answer.' },
  { value: 'dream', label: 'Dream setup', text: 'Tap the piece you would improve, then the square where you dream of putting it. I compare it with Stockfish\'s plan for the next moves.' },
];

export function ImaginationDrills({ theme, initial }: { theme: string; initial?: string }) {
  const [kind, setKind] = useState<Kind>((KINDS.find((k) => k.value === initial)?.value) ?? 'hunt');
  const themeKey = { hunt: 'img_brilliant', storm: 'img_storm', want: 'img_prophylaxis', target: 'img_target', hidden: 'img_hidden', sac: 'img_sac', dream: 'img_dream' }[kind];
  const d = useDrill(themeKey);
  return (
    <DrillShell title="Imagination" marks={d.marks} intro={KINDS.find((k) => k.value === kind)!.text}
      right={<button className="btn btn-sm" onClick={() => go('training/session/egtactics')}>Studies</button>}>
      <div className="mb-4"><Segmented value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k.value, label: k.label }))} /></div>
      {kind === 'hunt' && <Hunt theme={theme} rec={d.record} />}
      {kind === 'storm' && <Storm theme={theme} rec={d.record} />}
      {kind === 'want' && <Want theme={theme} rec={d.record} />}
      {kind === 'target' && <PuzzleWithText theme={theme} rec={d.record} pool={() => BANK.filter((e) => e.source === 'bank' && targetOf(e))} text={(e) => `Target: ${targetOf(e)}`} />}
      {kind === 'hidden' && <PuzzleWithText theme={theme} rec={d.record} pool={() => BANK.filter((e) => e.source === 'bank' && (e.theme === 'defense' || e.theme === 'mating_threat') && (e.evalCp ?? 0) < 150)} text={() => 'It looks dangerous. Find the move that holds the position.'} />}
      {kind === 'sac' && <Sac theme={theme} rec={d.record} />}
      {kind === 'dream' && <Dream theme={theme} rec={d.record} />}
    </DrillShell>
  );
}
type Rec = (ok: boolean, rating: number) => Promise<void>;

function Hunt({ theme, rec }: { theme: string; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const [showKind, setShowKind] = useState(false);
  const item = useMemo(() => pickOne(brilliantHunt(), rng(seed)), [seed]);
  const [res, setRes] = useState<null | boolean>(null);
  useEffect(() => { setRes(null); setShowKind(false); }, [item]);
  return (
    <DrillLayout board={<PuzzleBoard key={item.ex.id + seed} ex={item.ex} theme={theme} showSolution onDone={(o) => { setRes(o.success); void rec(o.success, item.ex.rating + 150); }} />}
      side={<Card>
        <p className="font-semibold">Find the move you would normally overlook.</p>
        {showKind || res !== null ? <p className="mt-1 text-sm text-brass-300">{HUNT_TEXT[item.kind]}</p> : <button className="btn btn-sm mt-2" onClick={() => setShowKind(true)}>What kind of move?</button>}
        {res !== null && <><p className={`mt-2 text-sm font-semibold ${res ? 'text-good' : 'text-mistake'}`}>{res ? 'Brilliant!' : 'Not this time.'}</p><p className="text-xs text-ink-300"><Explained text={item.ex.explanation} /></p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>}
      </Card>} />
  );
}

function Storm({ theme, rec }: { theme: string; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const ex = useMemo(() => pickOne(BANK.filter((e) => e.source === 'bank' && e.phase !== 'endgame'), rng(seed)), [seed]);
  const [cands, setCands] = useState<string[]>([]);
  const [start, setStart] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [top, setTop] = useState<{ uci: string; san: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setCands([]); setStart(null); setTop(null); }, [ex]);
  useEffect(() => { if (!start || top) return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, [start, !!top]);
  const left = start ? Math.max(0, 60000 - (now - start)) : 60000;
  const finish = async () => {
    if (busy || top) return;
    setBusy(true);
    try {
      const r = await coachEngine.analyze(ex.fen, { depth: 12, multipv: 5 });
      const best = scoreOf(r.lines[0]);
      const t = r.lines.filter(Boolean).filter((l) => winPct(best) - winPct(scoreOf(l)) < 15).map((l) => ({ uci: l.pv[0], san: new Chess(ex.fen).move({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), promotion: (l.pv[0][4] ?? undefined) as 'q' | undefined }).san }));
      setTop(t);
      const hits = cands.filter((c) => t.some((x) => x.uci === c)).length;
      void rec(hits >= Math.min(3, t.length), 1000 + t.length * 120);
    } catch { /* engine busy */ }
    setBusy(false);
  };
  useEffect(() => { if (start && left <= 0) void finish(); }, [left <= 0]);
  const side = ex.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const sanOf = (u: string) => { const c = new Chess(ex.fen); return tryMove(c, u)?.san ?? u; };
  return (
    <DrillLayout board={<Board fen={ex.fen} orientation={side} movable={top ? 'none' : side} onMove={(u) => { if (!start) setStart(Date.now()); if (!cands.includes(u)) setCands([...cands, u]); }}
      arrows={(top ? top.map((t) => ({ from: t.uci.slice(0, 2), to: t.uci.slice(2, 4), color: (cands.includes(t.uci) ? 'green' : 'yellow') as 'green' | 'yellow' })) : cands.map((c) => ({ from: c.slice(0, 2), to: c.slice(2, 4), color: 'blue' as const })))} theme={theme} />}
      side={<Card>
        <div className="flex justify-between"><span className="font-semibold">{cands.length} candidate{cands.length === 1 ? '' : 's'}</span><span className="tabular-nums text-ink-300">{(left / 1000).toFixed(0)}s</span></div>
        <div className="mt-2 flex flex-wrap gap-1">{cands.map((c) => <span key={c} className={`chip font-mono ${top ? (top.some((t) => t.uci === c) ? 'text-good border-good/50' : 'text-ink-400') : ''}`}>{sanOf(c)}</span>)}</div>
        {!top ? <button className="btn btn-primary mt-3 w-full" disabled={!cands.length || busy} onClick={finish}>{busy ? <Spinner /> : 'Done: compare with Stockfish'}</button>
          : <><p className="mt-3 text-sm">Serious moves here: <b className="font-mono">{top.map((t) => t.san).join(', ')}</b>. You found <b className="text-good">{cands.filter((c) => top.some((t) => t.uci === c)).length}</b> (green arrows); yellow = missed.</p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next position</button></>}
        <p className="mt-2 text-xs text-ink-400">Play each candidate on the board; it springs back so you can enter the next.</p>
      </Card>} />
  );
}

function Want({ theme, rec }: { theme: string; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const ex = useMemo(() => pickOne(threatPuzzles().filter((e) => nullMoveFen(e.fen)), rng(seed)), [seed]);
  const [step, setStep] = useState<'idea' | 'checking' | 'stop' | 'done'>('idea');
  const [idea, setIdea] = useState<{ ok: boolean; best: string; bestSan: string; mine: string } | null>(null);
  const [ok2, setOk2] = useState<boolean | null>(null);
  useEffect(() => { setStep('idea'); setIdea(null); setOk2(null); }, [ex]);
  const nm = nullMoveFen(ex.fen)!;
  const side = ex.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const them = side === 'white' ? 'black' : 'white';
  async function guess(u: string) {
    setStep('checking');
    try {
      const r = await coachEngine.analyze(nm, { depth: 12, multipv: 2 });
      const best = r.lines[0].pv[0];
      const after = new Chess(nm); const mv = tryMove(after, u);
      let ok = u === best;
      if (!ok && mv) { const s = await coachEngine.analyze(after.fen(), { depth: 10 }); ok = winPct(scoreOf(r.lines[0])) - winPct(-scoreOf(s.lines[0])) < 6; }
      setIdea({ ok, best, bestSan: new Chess(nm).move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: (best[4] ?? undefined) as 'q' | undefined }).san, mine: mv?.san ?? u });
    } catch { /* engine */ }
    setStep('stop');
  }
  return (
    <DrillLayout board={step === 'idea' || step === 'checking' ? <Board fen={nm} orientation={side} movable={step === 'idea' ? them : 'none'} onMove={guess} theme={theme} />
      : <PuzzleBoard key={ex.id} ex={{ ...ex, prevFen: undefined, lastMove: undefined }} theme={theme} onDone={(o) => { setOk2(o.success); setStep('done'); void rec(!!idea?.ok && o.success, ex.rating + 200); }} />}
      side={<Card>
        {step === 'idea' && <p className="font-semibold">Step 1: if it were {them === 'white' ? 'White' : 'Black'}'s move again, what would they play? Play it for them.</p>}
        {step === 'checking' && <p className="text-sm flex items-center gap-2"><Spinner /> Checking…</p>}
        {idea && <p className={`text-sm ${idea.ok ? 'text-good' : 'text-mistake'}`}>{idea.ok ? `Yes: ${idea.mine} is their idea.` : `Their real idea was ${idea.bestSan}.`}</p>}
        {step === 'stop' && <p className="mt-2 font-semibold">Step 2: now find your move that deals with it.</p>}
        {step === 'done' && <><p className={`mt-2 text-sm font-semibold ${ok2 ? 'text-good' : 'text-mistake'}`}>{ok2 ? 'Threat stopped!' : 'Not the right defence.'}</p><p className="text-xs text-ink-300"><Explained text={ex.explanation} /></p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>}
      </Card>} />
  );
}

function PuzzleWithText({ theme, rec, pool, text }: { theme: string; rec: Rec; pool: () => Exercise[]; text: (e: Exercise) => string }) {
  const [seed, setSeed] = useState(Date.now());
  const list = useMemo(pool, []);
  const ex = useMemo(() => pickOne(list, rng(seed)), [seed]);
  const [res, setRes] = useState<null | boolean>(null);
  useEffect(() => setRes(null), [ex]);
  if (!ex) return null;
  return (
    <DrillLayout board={<PuzzleBoard key={ex.id + seed} ex={ex} theme={theme} showSolution onDone={(o) => { setRes(o.success); void rec(o.success, ex.rating + 100); }} />}
      side={<Card>
        <p className="font-semibold text-brass-300">{text(ex)}</p>
        {res !== null && <><p className={`mt-2 text-sm font-semibold ${res ? 'text-good' : 'text-mistake'}`}>{res ? 'Found it!' : 'Missed.'}</p><p className="text-xs text-ink-300"><Explained text={ex.explanation} /></p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>}
      </Card>} />
  );
}

/** A sacrifice: either the puzzle's real (working) sacrifice, or a tempting one that fails (checked by the engine). */
function Sac({ theme, rec }: { theme: string; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const [q, setQ] = useState<{ fen: string; uci: string; san: string; works: boolean | null; why: string } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    (async () => {
      setQ(null); setPicked(null);
      const r = rng(seed);
      const real = brilliantHunt().filter((x) => x.kind === 'sacrifice');
      if (r() < 0.5 && real.length) {
        const it = pickOne(real, r);
        const c = new Chess(it.ex.fen); const mv = tryMove(c, it.ex.solution[0])!;
        if (!off) setQ({ fen: it.ex.fen, uci: it.ex.solution[0], san: mv.san, works: true, why: it.ex.explanation });
        return;
      }
      // A tempting capture of a defended piece by a bigger piece.
      for (let k = 0; k < 30; k++) {
        const ex = pickOne(BANK.filter((e) => e.source === 'bank'), r);
        const c = new Chess(ex.fen);
        const cand = c.moves({ verbose: true }).filter((m) => m.captured && VAL[m.piece] > VAL[m.captured] && c.attackers(m.to as Square, c.turn() === 'w' ? 'b' : 'w').length > 0 && m.lan !== ex.solution[0]);
        if (!cand.length) continue;
        const m = pickOne(cand, r);
        try {
          const best = await coachEngine.analyze(ex.fen, { depth: 11 });
          const after = new Chess(ex.fen); tryMove(after, m.lan);
          const s = await coachEngine.analyze(after.fen(), { depth: 11 });
          const loss = winPct(scoreOf(best.lines[0])) - winPct(-scoreOf(s.lines[0]));
          const works = loss < 8;
          if (!off) setQ({ fen: ex.fen, uci: m.lan, san: m.san, works, why: works ? `${m.san} gives the ${PIECE_NAME[m.piece]} for the ${PIECE_NAME[m.captured!]}, and the position holds up.` : `${m.san} gives the ${PIECE_NAME[m.piece]} for the ${PIECE_NAME[m.captured!]}, and nothing comes back: ${s.lines[0]?.pv.length ? 'the follow-up does not work.' : ''}` });
          return;
        } catch { return; }
      }
    })();
    return () => { off = true; };
  }, [seed]);
  if (!q) return <p className="text-sm flex items-center gap-2"><Spinner /> Setting up a sacrifice…</p>;
  const answer = q.works ? 'It works' : 'It fails';
  return (
    <DrillLayout board={<Board fen={q.fen} orientation={q.fen.split(' ')[1] === 'w' ? 'white' : 'black'} movable="none" theme={theme} arrows={[{ from: q.uci.slice(0, 2), to: q.uci.slice(2, 4), color: 'yellow' }]} />}
      side={<Card>
        <p className="font-semibold">Does the sacrifice <span className="font-mono">{q.san}</span> work?</p>
        <div className="mt-2"><Choice options={['It works', 'It fails']} answer={answer} picked={picked} onPick={(o) => { setPicked(o); void rec(o === answer, 1300); }} /></div>
        {picked && <><p className="mt-2 text-sm text-ink-300"><Explained text={q.why} /></p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>}
      </Card>} />
  );
}

function Dream({ theme, rec }: { theme: string; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const ex = useMemo(() => pickOne(BANK.filter((e) => e.source === 'bank' && e.phase === 'middlegame' && e.theme === 'advantage'), rng(seed)), [seed]);
  const [piece, setPiece] = useState<Square | null>(null);
  const [target, setTarget] = useState<Square | null>(null);
  const [plan, setPlan] = useState<{ from: string; to: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setPiece(null); setTarget(null); setPlan(null); }, [ex]);
  const me = ex.fen.split(' ')[1] as 'w' | 'b';
  async function compare(sq: Square) {
    setTarget(sq); setBusy(true);
    try {
      const r = await coachEngine.analyze(ex.fen, { depth: 16 });
      const pv = r.lines[0].pv.slice(0, 10);
      // Track where each of my pieces goes along the plan.
      const c = new Chess(ex.fen);
      const where = new Map<string, string>();
      pv.forEach((u, i) => { const mv = tryMove(c, u); if (!mv || i % 2) return; let origin = mv.from as string; for (const [k, v] of where) if (v === mv.from) origin = k; where.set(origin, mv.to); });
      const moves = [...where].map(([from, to]) => ({ from, to }));
      setPlan(moves);
      const hit = moves.some((m) => m.from === piece && (m.to === sq || Math.max(Math.abs(m.to.charCodeAt(0) - sq.charCodeAt(0)), Math.abs(Number(m.to[1]) - Number(sq[1]))) <= 1));
      void rec(hit, 1500);
    } catch { /* engine */ }
    setBusy(false);
  }
  const c = new Chess(ex.fen);
  const overlay: Record<string, string> = {};
  if (piece) overlay[piece] = 'rgba(108,150,230,.6)';
  if (target) overlay[target] = 'rgba(227,195,90,.65)';
  if (plan) for (const m of plan) { overlay[m.from] = overlay[m.from] ?? 'rgba(79,179,154,.35)'; overlay[m.to] = 'rgba(79,179,154,.6)'; }
  return (
    <DrillLayout board={<MiniBoard fen={ex.fen} theme={theme} orientation={me === 'w' ? 'white' : 'black'} overlay={overlay} onSquare={plan ? undefined : (s) => { const p = c.get(s); if (!piece) { if (p && p.color === me && p.type !== 'k') setPiece(s); } else if (!target) void compare(s); }} />}
      side={<Card>
        <p className="font-semibold">{!piece ? 'Tap the piece you would improve.' : !target ? `Where does the ${PIECE_NAME[c.get(piece)!.type]} on ${piece} belong? Tap the dream square (it doesn't have to be one move away).` : busy ? 'Comparing with Stockfish…' : 'Stockfish\'s plan:'}</p>
        {plan && <><ul className="mt-2 text-sm space-y-0.5">{plan.map((m) => <li key={m.from}>{PIECE_NAME[c.get(m.from as Square)?.type ?? 'p']} {m.from} → <b>{m.to}</b></li>)}</ul>
          <p className="mt-2 text-sm">{plan.some((m) => m.from === piece) ? (plan.some((m) => m.from === piece && m.to === target) ? '✅ Exactly the engine\'s idea.' : '🟡 Right piece, the engine takes it to another square (green).') : '❌ The engine improves other pieces first (green).'}</p>
          <button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next position</button></>}
        {piece && !target && <button className="btn btn-ghost btn-sm mt-2" onClick={() => setPiece(null)}>Choose another piece</button>}
      </Card>} />
  );
}
