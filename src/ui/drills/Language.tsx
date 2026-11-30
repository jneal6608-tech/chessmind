// Chess language: read, write, hear and picture algebraic notation.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../Board';
import { MiniBoard } from '../MiniBoard';
import { Card, Segmented } from '../common';
import { CoachSays } from '../Coach';
import { DrillShell, DrillLayout, Choice, useDrill } from './common';
import { readLine, nameThatMove, pictureIt, nameTheOpening, rng } from '../../training/drills';
import { sanToWords, sameMove, numbered, wordsPrompt } from '../../chess/language';
import { tryMove, START_FEN } from '../../chess/util';
import { speak } from '../coachUi';
import { useAppData } from '../../services/data';
import { useCoach } from '../../services/coach';

type Kind = 'read' | 'name' | 'words' | 'picture' | 'opening' | 'speed' | 'listen';
const KINDS: { value: Kind; label: string; text: string }[] = [
  { value: 'read', label: 'Read & play', text: 'A line is written in notation: play it on the board. Lines get longer as you get it right.' },
  { value: 'name', label: 'Name that move', text: 'The arrow shows a move: type it in notation (Nf3, exd5, O-O, Rxe8+, e8=Q).' },
  { value: 'words', label: 'Words → notation', text: 'I describe a move in words; you write it in notation.' },
  { value: 'picture', label: 'Picture it', text: 'Read the moves WITHOUT a board, then answer what stands on a square. This is how strong players read books and calculate.' },
  { value: 'opening', label: 'Name the opening', text: 'Which opening do these moves make?' },
  { value: 'speed', label: 'Speed read', text: 'The line flashes for a few seconds, then disappears: play it from memory.' },
  { value: 'listen', label: 'Listen', text: 'I read a move aloud; you play it on the board. Turn your sound on.' },
];

export function LanguageDrills({ theme, initial }: { theme: string; initial?: string }) {
  const [kind, setKind] = useState<Kind>((KINDS.find((k) => k.value === initial)?.value) ?? 'read');
  const d = useDrill(`lang_${kind}`);
  const [data] = useAppData();
  const coach = useCoach(data);
  return (
    <DrillShell title="Chess language" marks={d.marks} intro={<><b className="text-ink-100">Level {coach?.language.level}: {coach?.language.label}.</b> {KINDS.find((k) => k.value === kind)!.text}</>}>
      <div className="mb-4"><Segmented value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k.value, label: k.label }))} /></div>
      {(kind === 'read' || kind === 'speed' || kind === 'listen') && <ReadPlay key={kind} theme={theme} rec={d.record} mode={kind} />}
      {(kind === 'name' || kind === 'words') && <NameMove key={kind} theme={theme} rec={d.record} words={kind === 'words'} />}
      {kind === 'picture' && <Picture theme={theme} rec={d.record} />}
      {kind === 'opening' && <OpeningName theme={theme} rec={d.record} />}
    </DrillShell>
  );
}
type Rec = (ok: boolean, rating: number) => Promise<void>;

function ReadPlay({ theme, rec, mode }: { theme: string; rec: Rec; mode: 'read' | 'speed' | 'listen' }) {
  const [len, setLen] = useState(mode === 'listen' ? 4 : 4);
  const [seed, setSeed] = useState(Date.now());
  const drill = useMemo(() => readLine(len, seed), [len, seed]);
  const [ply, setPly] = useState(0);
  const [fen, setFen] = useState(START_FEN);
  const [wrong, setWrong] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [done, setDone] = useState<null | boolean>(null);
  const misses = useRef(0);
  useEffect(() => {
    setPly(0); setFen(START_FEN); setWrong(false); setDone(null); misses.current = 0;
    if (mode === 'speed') { setHidden(false); const t = setTimeout(() => setHidden(true), 1500 + len * 500); return () => clearTimeout(t); }
    if (mode === 'listen') setTimeout(() => speak(sanToWords(drill.sans[0])), 300);
  }, [drill]);
  function move(uci: string) {
    if (done !== null) return;
    const c = new Chess(fen);
    const want = drill.sans[ply];
    if (!sameMove(fen, want, uci)) { setWrong(true); misses.current++; setTimeout(() => setWrong(false), 700); if (misses.current >= 3) { setDone(false); void rec(false, drill.rating); setLen(Math.max(2, len - 1)); } return; }
    tryMove(c, uci);
    setFen(c.fen());
    const n = ply + 1;
    setPly(n);
    if (mode === 'listen' && drill.sans[n]) setTimeout(() => speak(sanToWords(drill.sans[n])), 350);
    if (n >= drill.sans.length) { const ok = misses.current === 0; setDone(ok); void rec(ok, drill.rating); if (ok) setLen(Math.min(16, len + 1)); }
  }
  return (
    <DrillLayout board={<div className={wrong ? 'shake' : ''}><Board fen={fen} movable={done === null ? 'both' : 'none'} onMove={move} theme={theme} /></div>}
      side={<Card>
        <div className="label">{drill.line.name}</div>
        {mode === 'listen' ? <p className="mt-2 text-sm">Move {ply + 1} of {drill.sans.length}. <button className="btn btn-sm ml-1" onClick={() => speak(sanToWords(drill.sans[ply] ?? ''))}>🔊 Repeat</button></p>
          : <p className={`mt-2 font-mono text-lg leading-relaxed ${hidden && done === null ? 'blur-md select-none' : ''}`}>{drill.sans.map((s, i) => <span key={i} className={i < ply ? 'text-good' : i === ply && done === null ? 'text-brass-300 underline' : 'text-ink-100'}>{i % 2 === 0 ? `${i / 2 + 1}.` : ''}{s} </span>)}</p>}
        {wrong && <p className="mt-1 text-sm text-mistake">Not that one: read it again.</p>}
        {done !== null && <><p className={`mt-2 text-sm font-semibold ${done ? 'text-good' : 'text-mistake'}`}>{done ? `Perfect! Next line: ${len} moves.` : `The line was: ${numbered(drill.sans)}`}</p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next line</button></>}
        {done === null && mode !== 'listen' && <p className="mt-3 text-xs text-ink-400">Stuck on a move? Tap it in the coach text anywhere in the app to see it in words: {drill.sans[ply] ? <b>{drill.sans[ply]} = {sanToWords(drill.sans[ply])}</b> : null}</p>}
      </Card>} />
  );
}

function NameMove({ theme, rec, words }: { theme: string; rec: Rec; words: boolean }) {
  const [seed, setSeed] = useState(Date.now());
  const d = useMemo(() => nameThatMove(seed), [seed]);
  const [txt, setTxt] = useState('');
  const [res, setRes] = useState<null | boolean>(null);
  useEffect(() => { setTxt(''); setRes(null); }, [d]);
  const side = d.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  return (
    <DrillLayout board={<Board fen={d.fen} orientation={side} movable="none" theme={theme} arrows={words && res === null ? [] : [{ from: d.uci.slice(0, 2), to: d.uci.slice(2, 4), color: 'blue' }]} />}
      side={<Card>
        {words ? <p className="text-sm">Write in notation: <b className="text-ink-100">{side === 'white' ? 'White' : 'Black'}: {wordsPrompt(d.san)}</b></p> : <p className="text-sm">Write the blue-arrow move in notation ({side === 'white' ? 'White' : 'Black'} to move).</p>}
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (res !== null || !txt.trim()) return; const ok = sameMove(d.fen, txt, d.uci) && (!words || true); setRes(ok); void rec(ok, d.rating); }}>
          <input className="input font-mono" autoFocus value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="e.g. Nxe5+" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          <button className="btn btn-primary" disabled={res !== null}>Check</button>
        </form>
        {res !== null && <><p className={`mt-2 text-sm font-semibold ${res ? 'text-good' : 'text-mistake'}`}>{res ? 'Correct!' : 'Not quite.'} The move is <span className="font-mono">{d.san}</span>: {sanToWords(d.san)}.</p>
          <ul className="mt-2 text-xs text-ink-400 space-y-0.5"><li>K Q R B N = king, queen, rook, bishop, knight; pawns have no letter.</li><li>x = takes · + = check · # = mate · O-O / O-O-O = castling · =Q = promotes.</li><li>If two pieces can go there, add the file or rank they come from: Nbd2, R1e2.</li></ul>
          <button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>}
      </Card>} />
  );
}

function Picture({ theme, rec }: { theme: string; rec: Rec }) {
  const [len, setLen] = useState(4);
  const [seed, setSeed] = useState(Date.now());
  const d = useMemo(() => pictureIt(len, seed), [len, seed]);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [d]);
  return (
    <DrillLayout board={picked ? <MiniBoard fen={d.fen} theme={theme} overlay={{ [d.square]: 'rgba(108,150,230,.55)' }} /> : <div className="card p-6 text-center text-ink-400 aspect-square flex items-center justify-center">No board: picture it in your head.</div>}
      side={<Card>
        <div className="label">From the starting position</div>
        <p className="mt-2 font-mono text-lg leading-relaxed">{numbered(d.sans)}</p>
        <p className="mt-3 font-semibold">What stands on {d.square} now?</p>
        <div className="mt-2"><Choice options={d.choices} answer={d.answer} picked={picked} onPick={(o) => { setPicked(o); const ok = o === d.answer; void rec(ok, d.rating); setLen(ok ? Math.min(14, len + 1) : Math.max(2, len - 1)); }} /></div>
        {picked && <button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next ({len} moves)</button>}
      </Card>} />
  );
}

function OpeningName({ theme, rec }: { theme: string; rec: Rec }) {
  const [seed, setSeed] = useState(Date.now());
  const d = useMemo(() => nameTheOpening(seed), [seed]);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [d]);
  const fen = useMemo(() => { const c = new Chess(); for (const s of d.sans) c.move(s); return c.fen(); }, [d]);
  return (
    <DrillLayout board={picked ? <MiniBoard fen={fen} theme={theme} /> : <div className="card p-6 text-center text-ink-400 aspect-square flex items-center justify-center font-mono text-lg">{numbered(d.sans)}</div>}
      side={<Card>
        <p className="font-mono">{numbered(d.sans)}</p>
        <p className="mt-2 font-semibold">Which opening is this?</p>
        <div className="mt-2"><Choice options={d.choices} answer={d.answer} picked={picked} onPick={(o) => { setPicked(o); void rec(o === d.answer, d.rating); }} /></div>
        {picked && <><p className="mt-2 text-sm text-ink-300">{d.full}</p><button className="btn btn-primary mt-3 w-full" onClick={() => setSeed(Date.now())}>Next</button></>}
      </Card>} />
  );
}
export { CoachSays, rng };
