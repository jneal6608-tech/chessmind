// Pieces the opening screens share: a line as moves, badges, adding a line.
import { useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../../ui/Board';
import { Modal, Segmented } from '../../ui/common';
import { Explained } from '../../ui/Explained';
import type { AppData } from '../../services/data';
import { COURSES, type Course } from '../../data/repertoire';
import { CHARACTER_TEXT, THEORY_TEXT, APPROACH_TEXT, type OpeningProfile } from '../../data/openingInfo';
import { repertoire as REP, type RepertoireLine } from '../../store/db';
import { tryMove, uid, formatLine } from '../../chess/util';
import { lookupOpening } from '../../openings/identify';

export interface PLine { id: string; name: string; color: 'w' | 'b'; uci: string[]; san: string[]; notes: Record<number, string>; trap?: { badPly: number; text: string }; courseId?: string; custom?: boolean }

export function toPLine(c: Course, l: Course['lines'][number]): PLine {
  const ch = new Chess();
  const uci: string[] = [], san: string[] = [];
  for (const s of l.san.split(' ')) { const m = ch.move(s); uci.push(m.lan); san.push(m.san); }
  return { id: l.id, name: l.name, color: c.color, uci, san, notes: l.notes ?? {}, trap: l.trap, courseId: c.id };
}
export function customToPLine(r: RepertoireLine): PLine {
  const ch = new Chess();
  const san = r.moves.map((u) => tryMove(ch, u)?.san ?? u);
  return { id: r.id, name: r.name, color: r.color, uci: r.moves, san, notes: r.notes ? { [r.moves.length - 1]: r.notes } : {}, custom: true };
}

export function findLine(data: AppData, id: string): PLine | undefined {
  for (const c of COURSES) { const l = c.lines.find((x) => x.id === id); if (l) return toPLine(c, l); }
  const r = data.repertoire.find((x) => x.id === id);
  return r ? customToPLine(r) : undefined;
}

const CHAR_TONE: Record<string, string> = { sharp: 'text-blunder border-blunder/50', balanced: 'text-brass-300 border-brass-600', positional: 'text-good border-good/50' };
export function ProfileBadges({ p }: { p: OpeningProfile }) {
  return (
    <div className="flex flex-wrap gap-1">
      <span className={`chip !text-[10px] ${CHAR_TONE[p.character]}`} title={CHARACTER_TEXT[p.character]}>{p.character}</span>
      <span className="chip !text-[10px]" title={THEORY_TEXT[p.theory]}>{p.theory} theory</span>
      <span className="chip !text-[10px]" title={APPROACH_TEXT[p.approach]}>{p.approach}</span>
    </div>
  );
}
/** What kind of opening this is, in plain words. */
export function About({ p }: { p: OpeningProfile }) {
  return (
    <div className="space-y-3 text-sm text-ink-200">
      <ProfileBadges p={p} />
      <p>{CHARACTER_TEXT[p.character]} {THEORY_TEXT[p.theory]} {APPROACH_TEXT[p.approach]}</p>
      <div><span className="label">Typical middlegame</span><p><Explained text={p.structure} /></p></div>
      <div><span className="label">Who it suits</span><p>{p.suits}</p></div>
      <div><span className="label">Know this first</span><p><Explained text={p.knowFirst} /></p></div>
    </div>
  );
}
export function Builder({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [moves, setMoves] = useState<string[]>([]);
  const [color, setColor] = useState<'w' | 'b'>('w');
  const [name, setName] = useState('');
  const ch = new Chess();
  for (const u of moves) tryMove(ch, u);
  const auto = lookupOpening(ch.fen())?.name;
  return (
    <Modal open={open} onClose={onClose} title="Add a repertoire line">
      <p className="text-xs text-ink-400 mb-2">Play the moves for both sides on the board.</p>
      <div className="max-w-[340px] mx-auto"><Board fen={ch.fen()} orientation={color === 'w' ? 'white' : 'black'} movable="both" onMove={(u) => setMoves([...moves, u])} lastMove={moves.length ? [moves[moves.length - 1].slice(0, 2), moves[moves.length - 1].slice(2, 4)] : undefined} /></div>
      <div className="mt-2 text-xs font-mono text-ink-300 min-h-4">{formatLine(new Chess().fen(), ch.history())}</div>
      <div className="mt-3 flex items-center gap-2"><Segmented value={color} onChange={setColor} options={[{ value: 'w', label: 'I play White' }, { value: 'b', label: 'I play Black' }]} />
        <button className="btn btn-sm" onClick={() => setMoves(moves.slice(0, -1))} disabled={!moves.length}>Undo</button></div>
      <input className="input mt-3" placeholder={auto ?? 'Name (e.g. "My Sicilian sideline")'} value={name} onChange={(e) => setName(e.target.value)} />
      <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={moves.length < 2} onClick={async () => { await REP.put({ id: uid(), color, name: name || auto || 'My line', moves, source: 'custom', created: Date.now() }); setMoves([]); setName(''); onClose(); }}>Save line</button></div>
    </Modal>
  );
}

/** Wins, draws and losses as one bar. */
export function ResultBar({ w, d, l }: { w: number; d: number; l: number }) {
  const n = Math.max(1, w + d + l), pct = (x: number) => `${(x / n) * 100}%`;
  return (
    <span className="flex h-5 w-full overflow-hidden rounded text-[11px] font-extrabold" title={`${w} won, ${d} drawn, ${l} lost`}>
      {w > 0 && <span className="grid place-items-center bg-brass-600 text-white" style={{ width: pct(w) }}>{w}</span>}
      {d > 0 && <span className="grid place-items-center bg-ink-600" style={{ width: pct(d) }}>{d}</span>}
      {l > 0 && <span className="grid place-items-center bg-[#c33] text-white" style={{ width: pct(l) }}>{l}</span>}
    </span>
  );
}
