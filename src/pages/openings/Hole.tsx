import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Solver } from '../../ui/Solver';
import { Page, Card } from '../../ui/common';
import { Explained } from '../../ui/Explained';
import { useCoach } from '../../services/coach';
import type { AppData } from '../../services/data';
import { repertoire as REP } from '../../store/db';
import { tryMove, uid } from '../../chess/util';

/** Drill a repertoire hole: the position from your games, find the right move. */
export function HoleDrill({ data, color, uci }: { data: AppData; color: 'w' | 'b'; uci: string }) {
  const coach = useCoach(data);
  const ucis = uci.split(',').filter(Boolean);
  const fen = useMemo(() => { const c = new Chess(); for (const u of ucis) tryMove(c, u); return c.fen(); }, [uci]);
  const hole = coach?.holes.find((h) => h.color === color && h.uciPath.join(',') === uci);
  const fixUci = useMemo(() => { if (!hole?.fix) return null; try { return new Chess(fen).move(hole.fix).lan; } catch { return null; } }, [hole?.fix, fen]);
  const myTurn = new Chess(fen).turn() === color;
  const [saved, setSaved] = useState(false);
  const san = useMemo(() => { const c = new Chess(); return ucis.map((u) => tryMove(c, u)?.san ?? u); }, [uci]);
  const line = san.map((s, i) => `${i % 2 === 0 ? `${i / 2 + 1}.` : ''}${s}`).join(' ');
  if (!(myTurn && fixUci)) return (
    <Page title="Repertoire hole" icon="tree" subtitle={line}>
      <Card>{hole && <p className="mb-3 text-sm"><Explained text={hole.text} /></p>}
        <p className="text-sm">Your results in this line are poor. Play it out against a bot that steers into it, with Coach mode on, and review the game afterwards.</p>
        <a className="btn btn-primary mt-3" href={`#/play/moves/${encodeURIComponent(uci)}/${encodeURIComponent(san.slice(-3).join(' '))}/${color}`}>Play this line against a bot</a></Card>
    </Page>
  );
  return (
    <Solver ex={{ id: `hole-${color}-${uci}`, source: 'game', kind: 'opening', theme: 'opening', fen, solution: [fixUci], rating: 1200, phase: 'opening', prompt: 'This position comes up in your games. Find the move to play here.', explanation: hole?.text ?? '', goal: 'best', tolerance: 4, title: 'Repertoire hole' }} mode="opening" title="Repertoire hole" icon="tree" back="openings/mine"
      progress={<div className="space-y-2"><p className="text-sm font-bold">{line}</p>{hole && <p className="text-sm text-ink-200"><Explained text={hole.text} /></p>}
        <button className="btn btn-sm" disabled={saved} onClick={async () => { await REP.put({ id: uid(), color, name: `Fix: ${san.slice(-3).join(' ')} ${hole?.fix ?? ''}`.trim(), moves: [...ucis, fixUci], source: 'custom', created: Date.now() }); setSaved(true); }}>{saved ? 'Added to my repertoire' : 'Add this line to my repertoire'}</button></div>} />
  );
}
