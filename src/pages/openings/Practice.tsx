// Play one line from memory; the result schedules its next review.
import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { Icon } from '../../ui/Icon';
import { Board } from '../../ui/Board';
import { BoardLayout, Panel, Page, Empty, Bar } from '../../ui/common';
import { Says, type Said } from '../../ui/Says';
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
  const [msg, setMsg] = useState<Said | null>(null);
  const [done, setDone] = useState(false);
  const [t0] = useState(Date.now());
  const [help, setHelp] = useState(0); // 1 the idea, 2 the move
  // A wrong move stays on the board for a moment, then goes back.
  const [tried, setTried] = useState<{ fen: string; uci: string } | null>(null);
  useEffect(() => { if (!tried) return; const t = setTimeout(() => setTried(null), 900); return () => clearTimeout(t); }, [tried]);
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
    if (done || tried || !userIdx(ply)) return;
    const expected = line!.uci[ply];
    if (uci === expected) { setPly(ply + 1); setMsg({ headline: `${line!.san[ply]}, correct!`, body: teachMove(ch.fen(), expected, line!.color, line!.notes[ply]).text, mood: 'happy', tone: 'best', k: 'best' }); setWrongSq(null); setHelp(0); playSound('move'); }
    else {
      setErrors((e) => e + 1);
      const after = new Chess(ch.fen());
      const san = after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as 'q' | undefined })?.san;
      const t = teachMove(ch.fen(), expected, line!.color, line!.notes[ply]);
      setMsg({ headline: `${san} is not this line.`, body: `${t.clue} Try again.`, mood: 'concerned', tone: 'mistake', k: 'mistake' });
      setTried({ fen: after.fen(), uci });
      setWrongSq(expected.slice(0, 2));
      playSound('bad');
    }
  }
  // Help counts as a mistake, so the line comes back sooner.
  function hint() {
    const t = teachMove(ch.fen(), line!.uci[ply], line!.color, line!.notes[ply]);
    if (!help) setErrors((e) => e + 1);
    setMsg(help ? { headline: `The move is ${line!.san[ply]}.`, body: t.text, mood: 'neutral', tone: 'good' } : { headline: 'Hint.', body: t.clue, mood: 'thinking', tone: 'good' });
    setHelp(help ? 2 : 1);
  }
  const want = !done && help === 2 && userIdx(ply) ? line.uci[ply] : null;
  const lastU = ply > 0 ? line.uci[ply - 1] : undefined;
  const back = line.courseId ? `openings/course/${line.courseId}` : 'openings/repertoire';
  return (
    <BoardLayout
      coach={<Says c={done ? { headline: errors ? 'Line finished.' : 'Perfect!', body: errors ? `${errors} mistake${errors === 1 ? '' : 's'} or hints. It comes back tomorrow.` : 'It comes back after a longer break.', mood: errors ? 'happy' : 'cool', tone: 'best' } : msg ?? { headline: `You are ${line.color === 'w' ? 'White' : 'Black'}.`, body: 'Play the line from memory.', mood: 'thinking', tone: 'good' }} voice={!!msg && data.settings.voice} />}
      board={<Board fen={tried?.fen ?? ch.fen()} orientation={line.color === 'w' ? 'white' : 'black'} movable={!done && !tried && userIdx(ply) ? (line.color === 'w' ? 'white' : 'black') : 'none'} onMove={onMove}
        lastMove={!tried && lastU ? [lastU.slice(0, 2), lastU.slice(2, 4)] : undefined} arrows={want && !tried ? [{ from: want.slice(0, 2), to: want.slice(2, 4), color: 'green' }] : []} highlights={tried ? { [tried.uci.slice(0, 2)]: 'hl-bad', [tried.uci.slice(2, 4)]: 'hl-bad' } : wrongSq && errors > 1 ? { [wrongSq]: 'hl-info' } : undefined} theme={data.settings.boardTheme} coords={data.settings.showCoords} />}
      panel={(
        <Panel title={line.name} icon="book" back={back} footer={done ? <div className="flex gap-2"><button className="btn flex-1" onClick={() => { setPly(0); setErrors(0); setDone(false); setMsg(null); setHelp(0); setWrongSq(null); }}>Again</button><button className="btn btn-primary flex-1" onClick={() => go(back)}>Done</button></div> : <button className="btn w-full" disabled={!userIdx(ply) || help >= 2} onClick={hint}><Icon name="bulb" size={20} />{help ? 'Show the move' : 'Hint'}</button>}>
          <Bar value={ply} max={line.uci.length} />
          <p className="mt-4 text-sm font-bold leading-relaxed text-ink-200">{formatLine(new Chess().fen(), line.san.slice(0, ply))}</p>
          {line.trap && ply > line.trap.badPly && <p className="mt-3 text-sm text-miss">{line.trap.text}</p>}
        </Panel>
      )}
    />
  );
}
