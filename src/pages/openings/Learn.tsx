import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../../ui/Board';
import { BoardLayout, Panel, Page, Empty } from '../../ui/common';
import { CoachSays } from '../../ui/Coach';
import { Explained } from '../../ui/Explained';
import { WhyBetter } from '../../ui/WhyBetter';
import type { AppData } from '../../services/data';
import { COURSES } from '../../data/repertoire';
import { analyzeCandidates, compareMoves, type Comparison } from '../../coach/compare';
import { coachEngine } from '../../engine/browser';
import { tryMove } from '../../chess/util';
import { playSound } from '../../services/sound';
import { go } from '../../services/router';
import { teachMove, lineSummary } from '../../openings/teachLine';
import { findLine } from './shared';

/**
 * Guided learning of one line: their moves are played and explained; before
 * each of YOUR moves the coach gives the idea, you find the move. A different
 * move gets an engine comparison: why the book move is better.
 */
export function LearnView({ data, lineId }: { data: AppData; lineId: string }) {
  const line = findLine(data, lineId);
  const course = line?.courseId ? COURSES.find((x) => x.id === line.courseId) : undefined;
  const [ply, setPly] = useState(0); // moves already on the board
  const [phase, setPhase] = useState<'ask' | 'explain' | 'wrong'>('explain');
  const [tried, setTried] = useState<string | null>(null);
  const [cmp, setCmp] = useState<Comparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const mine = (i: number) => (line!.color === 'w' ? i % 2 === 0 : i % 2 === 1);
  useEffect(() => {
    if (!line || ply >= line.uci.length) return;
    // Their move: play it and explain. Your move: ask with the idea as a clue.
    if (!mine(ply)) { const t = setTimeout(() => { setPly(ply + 1); setPhase('explain'); playSound('move'); }, 600); return () => clearTimeout(t); }
    setPhase('ask'); setTried(null); setCmp(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply, line?.id]);
  if (!line) return <Page title="Learn"><Empty>Line not found.</Empty></Page>;
  const done = ply >= line.uci.length && phase !== 'ask';
  const boardMoves = line.uci.slice(0, ply);
  const ch = new Chess(); for (const u of boardMoves) tryMove(ch, u);
  const fenNow = ch.fen();
  const before = (i: number) => { const c = new Chess(); for (const u of line.uci.slice(0, i)) tryMove(c, u); return c.fen(); };
  const lastT = ply > 0 ? teachMove(before(ply - 1), line.uci[ply - 1], line.color, line.notes[ply - 1]) : null;
  const askT = ply < line.uci.length && mine(ply) ? teachMove(fenNow, line.uci[ply], line.color, line.notes[ply]) : null;
  const lastU = ply > 0 ? line.uci[ply - 1] : undefined;

  async function onMove(uci: string) {
    if (phase !== 'ask' && phase !== 'wrong') return;
    const expected = line!.uci[ply];
    if (uci === expected) { setPly(ply + 1); setPhase('explain'); setCmp(null); playSound('good'); return; }
    const t = new Chess(fenNow); const m = tryMove(t, uci); if (!m) return;
    setTried(m.san); setPhase('wrong'); setMistakes((n) => n + 1); playSound('bad');
    setBusy(true); setCmp(null);
    try {
      const cands = await analyzeCandidates(coachEngine, fenNow, [expected, uci], 14);
      const b = cands.find((x) => x.uci === expected), y = cands.find((x) => x.uci === uci);
      if (b && y) setCmp(compareMoves(fenNow, b, y));
    } catch { /* engine busy */ } finally { setBusy(false); }
  }
  const back = line.courseId ? `openings/course/${line.courseId}` : 'openings/repertoire';
  return (
    <BoardLayout
      board={<Board fen={fenNow} orientation={line.color === 'w' ? 'white' : 'black'} movable={!done && (phase === 'ask' || phase === 'wrong') ? (line.color === 'w' ? 'white' : 'black') : 'none'} onMove={onMove}
        lastMove={lastU ? [lastU.slice(0, 2), lastU.slice(2, 4)] : undefined} theme={data.settings.boardTheme} coords={data.settings.showCoords} />}
      panel={(
        <Panel title={line.name} icon="book" back={back} footer={
          phase === 'wrong' ? <div className="flex gap-2"><button className="btn flex-1" onClick={() => { setPly(ply + 1); setPhase('explain'); setCmp(null); }}>Show me</button><button className="btn btn-primary flex-1" onClick={() => { setPhase('ask'); setCmp(null); }}>Try again</button></div>
            : done ? <div className="grid grid-cols-2 gap-2"><button className="btn btn-primary col-span-2" onClick={() => go(`openings/practice/${line.id}`)}>Practise from memory</button><button className="btn" onClick={() => go(`play/line/${line.id}`)}>Play it against a bot</button><button className="btn" onClick={() => { setPly(0); setMistakes(0); setPhase('explain'); }}>Again</button></div>
              : phase === 'ask' ? <button className="btn w-full" onClick={() => { setMistakes((n) => n + 1); setPly(ply + 1); setPhase('explain'); }}>Show me the move</button> : undefined}>
          <div className="mb-3 flex gap-0.5">{line.uci.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < ply ? 'bg-brass-400' : 'bg-ink-700'} ${mine(i) ? '' : 'opacity-50'}`} />)}</div>
          {lastT && phase !== 'wrong' && (
            <div className="mb-3 rounded-lg bg-ink-900 p-3 text-sm">
              <span className="mb-1 block font-extrabold">{Math.floor((ply - 1) / 2) + 1}{(ply - 1) % 2 === 0 ? '.' : '...'} {lastT.san}<span className="ml-2 text-xs text-ink-300">{lastT.mine ? 'your move' : 'their move'}</span></span>
              <Explained text={lastT.text} />
            </div>
          )}
          {!done && phase === 'ask' && askT && <CoachSays mood="thinking" size={56}><b className="block text-base">Your move</b><Explained text={askT.clue} /></CoachSays>}
          {phase === 'wrong' && askT && <CoachSays mood="concerned" size={56}><b>{tried}</b> isn't the book move. {busy ? 'Let me compare the two… ' : ''}The idea: <Explained text={askT.clue} /></CoachSays>}
          {phase === 'wrong' && cmp && <WhyBetter c={cmp} className="mt-3" title={`Why ${cmp.better.uci === line.uci[ply] ? cmp.better.san : cmp.worse.san} is the book move`} />}
          {done && (
            <div className="space-y-4">
              <CoachSays mood={mistakes ? 'happy' : 'cool'} size={56} text={mistakes ? `Line done with ${mistakes} slip${mistakes > 1 ? 's' : ''}. Now try it from memory.` : 'Line done without a slip. Now try it from memory.'} />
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
