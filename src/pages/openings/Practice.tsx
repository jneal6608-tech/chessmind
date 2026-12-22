// Play one line from memory; the result schedules its next review.
import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../../ui/Board';
import { BoardLayout, Panel, Page, Empty, Bar } from '../../ui/common';
import { CoachSays } from '../../ui/Coach';
import { Explained } from '../../ui/Explained';
import type { AppData } from '../../services/data';
import { attempts, srs } from '../../store/db';
import { nextCard } from '../../training/srs';
import { tryMove, uid, formatLine } from '../../chess/util';
import { playSound } from '../../services/sound';
import { go } from '../../services/router';
import { teachMove } from '../../openings/teachLine';
import { findLine } from './shared';

export function PracticeView({ data, lineId }: { data: AppData; lineId: string }) {
  const line = findLine(data, lineId);
  const [ply, setPly] = useState(0); // moves played so far
  const [errors, setErrors] = useState(0);
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState(false);
  const [t0] = useState(Date.now());
  const [wrongSq, setWrongSq] = useState<string | null>(null);
  const userIdx = (i: number) => (line!.color === 'w' ? i % 2 === 0 : i % 2 === 1);
  // The app plays the other side automatically, and records the result at the end.
  useEffect(() => {
    if (!line || done) return;
    if (ply >= line.uci.length) {
      setDone(true);
      const success = errors === 0;
      void attempts.add({ id: uid(), exerciseId: `line:${line.id}`, date: Date.now(), success, timeMs: Date.now() - t0, theme: 'opening', kind: 'opening', rating: 1000 + line.uci.length * 25, hints: 0, mode: 'opening' });
      void srs.get(`line:${line.id}`).then((c) => srs.put(nextCard(c, `line:${line.id}`, success, Date.now() - t0)));
      playSound(success ? 'good' : 'move');
      return;
    }
    if (!userIdx(ply)) { const t = setTimeout(() => setPly(ply + 1), 450); return () => clearTimeout(t); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply, done, line?.id]);
  if (!line) return <Page title="Practice"><Empty>Line not found.</Empty></Page>;
  const ch = new Chess();
  for (const u of line.uci.slice(0, ply)) tryMove(ch, u);
  function onMove(uci: string) {
    if (done || !userIdx(ply)) return;
    const expected = line!.uci[ply];
    if (uci === expected) { setPly(ply + 1); setMsg(`Correct. ${teachMove(ch.fen(), expected, line!.color, line!.notes[ply]).text}`); setWrongSq(null); playSound('move'); }
    else {
      setErrors((e) => e + 1);
      const san = new Chess(ch.fen()).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as 'q' | undefined })?.san;
      const t = teachMove(ch.fen(), expected, line!.color, line!.notes[ply]);
      setMsg(`${san} is not the repertoire move. The idea of the book move: ${t.clue}`);
      setWrongSq(expected.slice(0, 2));
      playSound('bad');
    }
  }
  const lastU = ply > 0 ? line.uci[ply - 1] : undefined;
  const back = line.courseId ? `openings/course/${line.courseId}` : 'openings/repertoire';
  return (
    <BoardLayout
      board={<Board fen={ch.fen()} orientation={line.color === 'w' ? 'white' : 'black'} movable={!done && userIdx(ply) ? (line.color === 'w' ? 'white' : 'black') : 'none'} onMove={onMove}
        lastMove={lastU ? [lastU.slice(0, 2), lastU.slice(2, 4)] : undefined} highlights={wrongSq && errors > 1 ? { [wrongSq]: 'hl-info' } : undefined} theme={data.settings.boardTheme} coords={data.settings.showCoords} />}
      panel={(
        <Panel title={line.name} icon="book" back={back} footer={done ? <div className="flex gap-2"><button className="btn flex-1" onClick={() => { setPly(0); setErrors(0); setDone(false); setMsg(''); }}>Again</button><button className="btn btn-primary flex-1" onClick={() => go(back)}>Done</button></div> : undefined}>
          <Bar value={ply} max={line.uci.length} />
          <div className="mt-4"><CoachSays mood={done ? (errors ? 'happy' : 'cool') : wrongSq ? 'concerned' : 'thinking'}>
            {done ? (errors ? `Finished with ${errors} mistake${errors === 1 ? '' : 's'}. This line comes back tomorrow.` : 'Perfect! This line comes back after a longer break.') : msg ? <Explained text={msg} /> : `Play the ${line.color === 'w' ? 'White' : 'Black'} moves from memory. I'll play the other side.`}
          </CoachSays></div>
          <p className="mt-4 text-sm font-bold leading-relaxed text-ink-200">{formatLine(new Chess().fen(), line.san.slice(0, ply))}</p>
          {line.trap && ply > line.trap.badPly && <p className="mt-3 text-sm text-miss">{line.trap.text}</p>}
        </Panel>
      )}
    />
  );
}
