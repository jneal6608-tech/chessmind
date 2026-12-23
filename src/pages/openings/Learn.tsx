import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../../ui/Board';
import { BoardLayout, Panel, More, Page, Empty } from '../../ui/common';
import { Says, SideMark, type Said } from '../../ui/Says';
import { Explained } from '../../ui/Explained';
import { CompareTwo } from '../../ui/CompareTwo';
import { badgeFor } from '../../ui/classes';
import type { AppData } from '../../services/data';
import { COURSES } from '../../data/repertoire';
import { judgeTry, tryWords } from '../../coach/better';
import { coachEngine } from '../../engine/browser';
import { tryMove } from '../../chess/util';
import { playSound } from '../../services/sound';
import { go } from '../../services/router';
import { teachMove, lineSummary } from '../../openings/teachLine';
import { findLine } from './shared';

/**
 * Guided learning of one line: their moves are played and explained; before
 * each of YOUR moves the coach gives the idea, you find the move. A different
 * move gets one short reason and another try.
 */
export function LearnView({ data, lineId }: { data: AppData; lineId: string }) {
  const line = findLine(data, lineId);
  const course = line?.courseId ? COURSES.find((x) => x.id === line.courseId) : undefined;
  const [ply, setPly] = useState(0); // moves already on the board
  const [said, setSaid] = useState<Said | null>(null);
  const [trying, setTrying] = useState<{ fen: string; uci: string; badge?: ReturnType<typeof badgeFor> } | null>(null);
  const [tried, setTried] = useState<{ fen: string; uci: string; book: string } | null>(null); // the last other move, for "More"
  const [mistakes, setMistakes] = useState(0);
  const token = useRef(0);
  const mine = (i: number) => (line!.color === 'w' ? i % 2 === 0 : i % 2 === 1);
  useEffect(() => {
    token.current++; setTrying(null); setSaid(null);
    if (!line || ply >= line.uci.length || mine(ply)) return () => { token.current++; };
    const t = setTimeout(() => { setPly(ply + 1); playSound('move'); }, ply ? 1400 : 600); // time to read why your move was good
    return () => { clearTimeout(t); token.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply, line?.id]);
  if (!line) return <Page title="Learn"><Empty>Line not found.</Empty></Page>;
  const done = ply >= line.uci.length;
  const fenAt = (i: number) => { const c = new Chess(); for (const u of line.uci.slice(0, i)) tryMove(c, u); return c.fen(); };
  const fenNow = fenAt(ply), yours = !done && mine(ply);
  const lastT = ply > 0 ? teachMove(fenAt(ply - 1), line.uci[ply - 1], line.color, line.notes[ply - 1]) : null;
  const askT = yours ? teachMove(fenNow, line.uci[ply], line.color, line.notes[ply]) : null;
  const lastU = ply > 0 ? line.uci[ply - 1] : undefined;

  async function onMove(uci: string) {
    if (!yours || trying) return;
    const book = line!.uci[ply];
    if (uci === book) { setPly(ply + 1); setTried(null); playSound('good'); return; }
    const c = new Chess(fenNow), m = tryMove(c, uci); if (!m) return;
    const t = ++token.current;
    setTrying({ fen: c.fen(), uci });
    setSaid({ headline: `${m.san}?`, body: 'Let me check.', mood: 'thinking', tone: 'good' });
    const r = await judgeTry(coachEngine, fenNow, book, uci).catch(() => null);
    if (t !== token.current) return;
    const ok = !!r && r.verdict !== 'bad';
    playSound(ok ? 'good' : 'bad'); if (!ok) setMistakes((n) => n + 1);
    setSaid(ok ? { headline: `${m.san} is playable, but it is not this line.`, body: `${askT!.clue} Try again.`, mood: 'neutral', tone: 'good', k: 'good' } : r ? { ...tryWords(r), mood: 'concerned', tone: 'mistake', k: 'mistake' } : { headline: `${m.san} is not the move.`, body: `${askT!.clue} Try again.`, mood: 'concerned', tone: 'mistake', k: 'mistake' });
    setTrying({ fen: c.fen(), uci, badge: badgeFor(uci.slice(2, 4), ok ? 'good' : 'mistake') });
    setTried({ fen: fenNow, uci, book });
    setTimeout(() => { if (t === token.current) setTrying(null); }, 1300);
  }
  const back = line.courseId ? `openings/course/${line.courseId}` : 'openings/repertoire';
  const c: Said = said ?? (done ? { headline: 'Line done!', body: mistakes ? `${mistakes} slip${mistakes > 1 ? 's' : ''}. Now try it from memory.` : 'Not one slip. Now try it from memory.', mood: mistakes ? 'happy' : 'cool', tone: 'best' }
    : yours ? { headline: 'Your move.', body: askT!.clue, mood: 'thinking', tone: 'good' } : lastT ? { headline: `${lastT.san}.`, body: lastT.text, mood: 'happy', tone: 'good' } : { headline: `${line.name}.`, body: 'They move first.', mood: 'neutral', tone: 'good' });
  return (
    <BoardLayout
      coach={<Says c={c} mark={yours && !said ? <SideMark side={line.color} /> : undefined} voice={data.settings.voice} />}
      board={<Board fen={trying?.fen ?? fenNow} badge={trying?.badge} orientation={line.color === 'w' ? 'white' : 'black'} movable={yours && !trying ? (line.color === 'w' ? 'white' : 'black') : 'none'} onMove={onMove}
        lastMove={trying ? [trying.uci.slice(0, 2), trying.uci.slice(2, 4)] : lastU ? [lastU.slice(0, 2), lastU.slice(2, 4)] : undefined} theme={data.settings.boardTheme} coords={data.settings.showCoords} />}
      panel={(
        <Panel title={line.name} icon="book" back={back} footer={
          done ? <div className="grid grid-cols-2 gap-2"><button className="btn btn-primary col-span-2" onClick={() => go(`openings/practice/${line.id}`)}>Practise from memory</button><button className="btn" onClick={() => go(`play/line/${line.id}`)}>Play a bot</button><button className="btn" onClick={() => { setPly(0); setMistakes(0); setTried(null); }}>Again</button></div>
            : <button className="btn w-full" disabled={!yours} onClick={() => { setMistakes((n) => n + 1); setTried(null); setPly(ply + 1); }}>Show the move</button>}>
          <div className="mb-3 flex gap-0.5">{line.uci.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < ply ? 'bg-brass-400' : 'bg-ink-700'} ${mine(i) ? '' : 'opacity-50'}`} />)}</div>
          {lastT && <p className="text-sm"><b>{Math.floor((ply - 1) / 2) + 1}{(ply - 1) % 2 === 0 ? '.' : '...'} {lastT.san}</b> <span className="text-ink-300"><Explained text={lastT.text} /></span></p>}
          {(lastT?.more || tried) && <More key={`${ply}-${tried?.uci ?? ''}`} className="mt-1">
            {tried && <CompareTwo fen={tried.fen} a={tried.book} b={tried.uci} title="This shows the book move" />}
            {lastT?.more && <p className="rounded-lg bg-ink-900 p-3 text-sm"><Explained text={lastT.more} /></p>}
          </More>}
          {done && (
            <div className="mt-3 space-y-4">
              <div className="text-sm"><h2 className="font-extrabold">Where this leaves you</h2><ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-200">{lineSummary(fenNow, line.color).map((x) => <li key={x}>{x}</li>)}</ul></div>
              {course && <div className="text-sm"><h2 className="font-extrabold">Your plans from here</h2><ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-200">{course.plans.map((x) => <li key={x}><Explained text={x} /></li>)}</ul></div>}
              <button className="text-sm font-bold text-brass-300" onClick={() => go(`analysis/${encodeURIComponent(fenNow)}`)}>Analyse this position</button>
            </div>
          )}
        </Panel>
      )}
    />
  );
}
