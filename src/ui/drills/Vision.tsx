// Vision drills: coordinates, board memory, loose-piece scan, count the
// checks/captures, knight routes.
import { useEffect, useMemo, useState } from 'react';
import type { Square } from 'chess.js';
import { MiniBoard } from '../MiniBoard';
import { Board } from '../Board';
import { Card, Segmented } from '../common';
import { CoachSays } from '../Coach';
import { DrillShell, DrillLayout, Choice, useDrill } from './common';
import { memoryDrill, scanDrill, countDrill, knightRoute, knightSteps, squaresOf, ALL_SQUARES, rng, pickOne } from '../../training/drills';

type Kind = 'coords' | 'memory' | 'scan' | 'checks' | 'knight';
const KINDS: { value: Kind; label: string; text: string }[] = [
  { value: 'coords', label: 'Coordinates', text: 'Tap the square I name, as fast as you can (30 seconds). Knowing every square instantly makes calculation and notation effortless.' },
  { value: 'memory', label: 'Board memory', text: 'Study the position, then the pieces disappear. Answer from memory: this is the visualisation muscle behind calculation.' },
  { value: 'scan', label: 'Loose pieces', text: 'Tap every piece (either colour) that can be won right now: attacked more than it is defended. Strong players see these at a glance.' },
  { value: 'checks', label: 'Count the checks', text: 'How many checks does the side to move have? Forcing moves first: never miss one.' },
  { value: 'knight', label: 'Knight routes', text: 'Take the knight to the target in as few moves as possible, avoiding the red squares. Tap each square of the route.' },
];

export function VisionDrills({ theme, initial }: { theme: string; initial?: string }) {
  const [kind, setKind] = useState<Kind>((KINDS.find((k) => k.value === initial)?.value) ?? 'coords');
  const d = useDrill(`vis_${kind}`);
  return (
    <DrillShell title="Board vision" marks={d.marks} intro={KINDS.find((k) => k.value === kind)!.text}>
      <div className="mb-4"><Segmented value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k.value, label: k.label }))} /></div>
      {kind === 'coords' && <Coords theme={theme} rec={d.record} />}
      {kind === 'memory' && <Memory theme={theme} rec={d.record} />}
      {kind === 'scan' && <Scan theme={theme} rec={d.record} />}
      {kind === 'checks' && <Checks theme={theme} rec={d.record} />}
      {kind === 'knight' && <Knight theme={theme} rec={d.record} />}
    </DrillShell>
  );
}
type Rec = (ok: boolean, rating: number) => Promise<void>;

function Coords({ theme, rec }: { theme: string; rec: Rec }) {
  const [orient, setOrient] = useState<'white' | 'black'>('white');
  const [run, setRun] = useState<{ start: number; target: Square; score: number; miss: number; flash?: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [best, setBest] = useState(0);
  const r = useMemo(() => rng(Date.now()), []);
  useEffect(() => { if (!run) return; const t = setInterval(() => setNow(Date.now()), 100); return () => clearInterval(t); }, [!!run]);
  const left = run ? Math.max(0, 30000 - (now - run.start)) : 0;
  useEffect(() => {
    if (run && left <= 0) { const score = run.score; setBest((b) => Math.max(b, score)); void rec(score >= 15, 600 + score * 40); setRun(null); }
  }, [left <= 0]);
  return (
    <DrillLayout board={<MiniBoard orientation={orient} theme={theme} coords={false} onSquare={(s) => {
      if (!run || left <= 0) return;
      if (s === run.target) setRun({ ...run, score: run.score + 1, target: pickOne(ALL_SQUARES, r), flash: s });
      else setRun({ ...run, miss: run.miss + 1, flash: '!' + s });
    }} overlay={run?.flash ? { [run.flash.replace('!', '')]: run.flash.startsWith('!') ? 'rgba(224,90,79,.6)' : 'rgba(79,179,154,.6)' } : {}} />}
      side={<>
        <Card>
          {run ? <><div className="text-center"><div className="label">Find</div><div className="h-display text-6xl text-brass-300">{run.target}</div><div className="mt-2 text-sm text-ink-300 tabular-nums">{(left / 1000).toFixed(1)}s · {run.score} found · {run.miss} misses</div></div></>
            : <div className="text-center"><p className="text-sm text-ink-300">Best this session: <b>{best}</b>. 15+ in 30 seconds is fluent; 25+ is excellent.</p>
              <div className="mt-3"><Segmented value={orient} onChange={setOrient} options={[{ value: 'white', label: 'As White' }, { value: 'black', label: 'As Black' }]} /></div>
              <button className="btn btn-primary mt-3 w-full" onClick={() => setRun({ start: Date.now(), target: pickOne(ALL_SQUARES, r), score: 0, miss: 0 })}>Start (30s)</button></div>}
        </Card>
      </>} />
  );
}

function Memory({ theme, rec }: { theme: string; rec: Rec }) {
  const [level, setLevel] = useState(1);
  const [seed, setSeed] = useState(Date.now());
  const drill = useMemo(() => memoryDrill(level, seed), [seed, level]);
  const [phase, setPhase] = useState<'look' | 'ask' | 'done'>('look');
  const [qi, setQi] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [right, setRight] = useState(0);
  const [left, setLeft] = useState(drill.showMs);
  useEffect(() => { setPhase('look'); setQi(0); setPicked(null); setRight(0); setLeft(drill.showMs); const s = Date.now(); const t = setInterval(() => { const l = drill.showMs - (Date.now() - s); setLeft(l); if (l <= 0) { clearInterval(t); setPhase('ask'); } }, 100); return () => clearInterval(t); }, [drill]);
  const q = drill.questions[qi];
  const answer = (ok: boolean) => {
    const r = right + (ok ? 1 : 0);
    setRight(r);
    setTimeout(() => {
      if (qi + 1 < drill.questions.length) { setQi(qi + 1); setPicked(null); }
      else { setPhase('done'); const pass = r === drill.questions.length; void rec(pass, drill.rating); if (pass && level < 6) setLevel(level + 1); else if (!pass && r <= 1 && level > 1) setLevel(level - 1); }
    }, 700);
  };
  const correctSquares = q?.kind === 'where' && q.piece ? squaresOf(drill.fen, q.piece) : [];
  return (
    <DrillLayout board={<MiniBoard fen={drill.fen} theme={theme} hidePieces={phase === 'ask'} onSquare={phase === 'ask' && q?.kind === 'where' && !picked ? (s) => { setPicked(s); answer(correctSquares.includes(s)); } : undefined}
      overlay={phase === 'ask' && q?.kind === 'what' ? { [q.square!]: 'rgba(108,150,230,.55)' } : picked && q?.kind === 'where' ? Object.fromEntries([...correctSquares.map((s) => [s, 'rgba(79,179,154,.6)']), ...(correctSquares.includes(picked as Square) ? [] : [[picked, 'rgba(224,90,79,.6)']])]) : {}} />}
      side={<Card>
        <div className="label">Level {level}</div>
        {phase === 'look' && <p className="mt-1 text-sm">Memorise the position… <b className="tabular-nums">{Math.ceil(left / 1000)}s</b></p>}
        {phase === 'ask' && q && <><p className="mt-1 font-semibold">{q.text}</p>{q.kind === 'what' && <div className="mt-2"><Choice options={q.choices} answer={q.answer} picked={picked} onPick={(o) => { setPicked(o); answer(o === q.answer); }} /></div>}</>}
        {phase === 'done' && <><p className="mt-1 text-sm">{right}/{drill.questions.length} correct.</p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next position</button></>}
      </Card>} />
  );
}

function Scan({ theme, rec }: { theme: string; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const drill = useMemo(() => scanDrill(seed), [seed]);
  const [sel, setSel] = useState<Square[]>([]);
  const [done, setDone] = useState(false);
  useEffect(() => { setSel([]); setDone(false); }, [drill]);
  const overlay: Record<string, string> = {};
  for (const s of sel) overlay[s] = done ? (drill.answer.includes(s) ? 'rgba(79,179,154,.6)' : 'rgba(224,90,79,.6)') : 'rgba(108,150,230,.5)';
  if (done) for (const s of drill.answer) if (!sel.includes(s)) overlay[s] = 'rgba(227,195,90,.65)';
  const ok = done && sel.length === drill.answer.length && sel.every((s) => drill.answer.includes(s));
  return (
    <DrillLayout board={<MiniBoard fen={drill.fen} theme={theme} overlay={overlay} onSquare={done ? undefined : (s) => setSel(sel.includes(s) ? sel.filter((x) => x !== s) : [...sel, s])} />}
      side={<Card>
        <p className="text-sm">Tap every loose piece, then check. <span className="text-ink-400">({sel.length} selected)</span></p>
        {done ? <><p className={`mt-2 text-sm font-semibold ${ok ? 'text-good' : 'text-mistake'}`}>{ok ? 'All of them!' : `There ${drill.answer.length === 1 ? 'was' : 'were'} ${drill.answer.length}: yellow = missed, red = not loose.`}</p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>
          : <button className="btn btn-primary mt-3 w-full" onClick={() => { setDone(true); const good = sel.length === drill.answer.length && sel.every((s) => drill.answer.includes(s)); void rec(good, drill.rating); }}>Check</button>}
      </Card>} />
  );
}

function Checks({ theme, rec }: { theme: string; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const [kind, setKind] = useState<'checks' | 'captures'>('checks');
  const drill = useMemo(() => countDrill(seed, kind), [seed, kind]);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [drill]);
  if (!drill) return null;
  const n = drill.answer.length;
  return (
    <DrillLayout board={<Board fen={drill.fen} orientation={drill.fen.split(' ')[1] === 'w' ? 'white' : 'black'} movable="none" theme={theme} arrows={picked !== null ? drill.answer.map((u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), color: 'yellow' as const })) : []} />}
      side={<Card>
        <Segmented value={kind} onChange={(k) => { setKind(k); setSeed(Date.now()); }} options={[{ value: 'checks', label: 'Checks' }, { value: 'captures', label: 'Captures' }]} />
        <p className="mt-3 text-sm font-semibold">How many {kind} does {drill.fen.split(' ')[1] === 'w' ? 'White' : 'Black'} have?</p>
        <div className="mt-2 grid grid-cols-4 gap-2">{[1, 2, 3, 4, 5, 6, 7, 8].map((k) => <button key={k} disabled={picked !== null} onClick={() => { setPicked(k); void rec(k === n, drill.rating); }} className={`btn ${picked !== null && k === n ? '!border-good !bg-good/15' : picked === k ? '!border-blunder !bg-blunder/15' : ''}`}>{k}</button>)}</div>
        {picked !== null && <><p className="mt-3 text-sm">{n}: <span className="font-mono">{drill.sans.join(', ')}</span></p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>}
      </Card>} />
  );
}

function Knight({ theme, rec }: { theme: string; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const drill = useMemo(() => knightRoute(seed), [seed]);
  const [path, setPath] = useState<Square[]>([]);
  const [result, setResult] = useState<null | boolean>(null);
  useEffect(() => { setPath([]); setResult(null); }, [drill]);
  const cur = path[path.length - 1] ?? drill.from;
  const fen = `8/8/8/8/8/8/8/8 w - - 0 1`;
  const overlay: Record<string, string> = { [drill.to]: 'rgba(79,179,154,.65)' };
  for (const b of drill.blocked) overlay[b] = 'rgba(224,90,79,.55)';
  for (const p of path) overlay[p] = 'rgba(108,150,230,.55)';
  const labels: Record<string, string> = { [drill.from]: '♞', [drill.to]: '◎' };
  path.forEach((p, i) => { labels[p] = String(i + 1); });
  return (
    <DrillLayout board={<MiniBoard fen={fen} theme={theme} overlay={overlay} labels={labels} onSquare={result !== null ? undefined : (s) => {
      if (!knightSteps(cur).includes(s) || drill.blocked.includes(s)) return;
      const np = [...path, s];
      setPath(np);
      if (s === drill.to) { const ok = np.length === drill.moves; setResult(ok); void rec(ok, drill.rating); }
      else if (np.length >= drill.moves + 2) { setResult(false); void rec(false, drill.rating); }
    }} />}
      side={<Card>
        <p className="text-sm">Knight from <b>{drill.from}</b> to <b>{drill.to}</b>. Shortest route: <b>{drill.moves}</b> moves. Avoid red squares.</p>
        {result !== null ? <><p className={`mt-2 text-sm font-semibold ${result ? 'text-good' : 'text-mistake'}`}>{result ? 'Perfect route!' : `Took ${path.length}; the shortest is ${drill.moves}.`}</p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>
          : <button className="btn btn-ghost btn-sm mt-2" onClick={() => setPath(path.slice(0, -1))} disabled={!path.length}>Undo</button>}
      </Card>} />
  );
}
export { CoachSays };
