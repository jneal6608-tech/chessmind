// ONE OPENING: its lines explained move by move, the explorer, videos, your
// own games in it, and puzzles that come out of it.
import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../../ui/Board';
import { Says } from '../../ui/Says';
import { BoardLayout, Panel, More, Page, Empty, Spinner } from '../../ui/common';
import { Icon } from '../../ui/Icon';
import { Stepper } from '../../ui/Stepper';
import { Explained } from '../../ui/Explained';
import { CoachSays } from '../../ui/Coach';
import { VideoShelf } from '../../ui/Video';
import { GameRow } from '../../ui/GameRow';
import { PuzzleSet } from '../../ui/PuzzleSet';
import { useCoach } from '../../services/coach';
import type { AppData } from '../../services/data';
import { COURSE_BY_ID, type Course } from '../../data/repertoire';
import { PROFILES, LINE_ABOUT } from '../../data/openingInfo';
import { videosFor } from '../../data/videos';
import { resultsFor, courseMoves } from '../../analysis/openingResults';
import { chooseSet, decodePuzzle, loadOpeningPuzzles } from '../../training/library';
import { repertoire as REP } from '../../store/db';
import { tryMove, uid } from '../../chess/util';
import { lookupOpening } from '../../openings/identify';
import { teachMove, lineSummary, shorten } from '../../openings/teachLine';
import { go } from '../../services/router';
import { Explore } from './Lines';
import { About, ResultBar, toPLine } from './shared';

type Tab = 'learn' | 'explore' | 'watch' | 'games' | 'puzzles';
export function CoursePage({ data, id }: { data: AppData; id: string }) {
  const c = COURSE_BY_ID.get(id);
  if (!c) return <Page title="Openings" icon="book"><Empty>Opening not found. <a className="font-bold text-brass-300" href="#/openings">All openings</a></Empty></Page>;
  return <View c={c} data={data} />;
}
function View({ c, data }: { c: Course; data: AppData }) {
  const coach = useCoach(data);
  const [tab, setTab] = useState<Tab>('learn');
  const videos = videosFor(`opening:${c.id}`);
  const lines = useMemo(() => c.lines.map((l) => toPLine(c, l)), [c]);
  const start = useMemo(() => courseMoves(c), [c]);
  // Open on the first line you have not mastered, at the opening's own position.
  const [idx, setIdx] = useState(() => Math.max(0, lines.findIndex((l) => !data.cards.get(`line:${l.id}`)?.lastSuccess)));
  const line = lines[idx];
  const [at, setAt] = useState(() => { let n = 0; while (n < start.length && line.san[n] === start[n]) n++; return n; });
  const [set, setSet] = useState(0);
  const [score, setScore] = useState<{ right: number; total: number } | null>(null);
  const head = {
    title: c.name, back: 'openings', tab, onTab: (t: string) => setTab(t as Tab),
    tabs: [{ id: 'learn', label: 'Learn', icon: 'learn' as const }, { id: 'explore', label: 'Explore', icon: 'tree' as const }, ...(videos.length ? [{ id: 'watch', label: 'Watch', icon: 'video' as const }] : []), { id: 'games', label: 'Games', icon: 'review' as const }, { id: 'puzzles', label: 'Puzzles', icon: 'puzzle' as const }],
  };
  if (tab === 'explore' && coach) return <Explore c={coach} data={data} color={c.color} start={start}>{(p) => <BoardLayout board={p.board} panel={<Panel {...head} footer={p.footer} actions={p.actions}>{p.body}</Panel>} />}</Explore>;
  if (tab === 'puzzles' && !score) return (
    <PuzzleSet key={set} data={data} mode="opening" load={async () => { const rows = await loadOpeningPuzzles(c.id); const r = data.strength.rating; return chooseSet(rows, { count: 5, lo: r - 200, hi: r + 150, seen: new Set(data.attempts.map((a) => a.exerciseId)), rand: Math.random }).map(decodePuzzle); }} onEnd={(right, total) => setScore({ right, total })}>
      {(s) => <BoardLayout board={s.board} coach={s.coach} panel={<Panel {...head} footer={s.footer}>{s.body}</Panel>} />}
    </PuzzleSet>
  );

  const ch = new Chess(); for (const u of line.uci.slice(0, at)) tryMove(ch, u);
  const lastU = at ? line.uci[at - 1] : undefined;
  const board = <Board fen={ch.fen()} orientation={c.color === 'w' ? 'white' : 'black'} movable="none" lastMove={lastU ? [lastU.slice(0, 2), lastU.slice(2, 4)] : undefined} theme={data.settings.boardTheme} coords={data.settings.showCoords} />;
  if (tab === 'puzzles') return (
    <BoardLayout board={board} panel={<Panel {...head} footer={<div className="flex gap-2"><button className="btn flex-1" onClick={() => go(`puzzles/opening/${c.id}`)}>Keep going, no limit</button><button className="btn btn-primary flex-1" onClick={() => { setScore(null); setSet(set + 1); }}>Five more</button></div>}><CoachSays mood={score!.right === score!.total ? 'cool' : 'happy'} size={56} text={score!.total ? `${score!.right} of ${score!.total} solved on the first try. These all come from real ${c.name} games.` : 'Puzzles need a connection the first time.'} /></Panel>} />
  );
  if (tab === 'watch') return <BoardLayout board={board} panel={<Panel {...head}><VideoShelf videos={videos} title="" /></Panel>} />;
  if (tab === 'games') return <BoardLayout board={board} panel={<Panel {...head}><Games c={c} data={data} /></Panel>} />;

  const before = new Chess(); for (const u of line.uci.slice(0, Math.max(0, at - 1))) tryMove(before, u);
  const t = at ? teachMove(before.fen(), line.uci[at - 1], c.color, line.notes[at - 1]) : null;
  const inRep = data.repertoire.some((r) => r.moves.join(' ') === line.uci.join(' '));
  const name = at ? lookupOpening(ch.fen())?.name : undefined;
  const mastered = (lid: string) => !!data.cards.get(`line:${lid}`)?.lastSuccess;
  return (
    <BoardLayout board={board} coach={<Says c={t ? { headline: `${t.san}.`, body: t.text, mood: 'neutral', tone: 'good' } : { headline: `${c.name}.`, body: shorten(c.summary) || c.ideas[0], mood: 'happy', tone: 'good' }} />} panel={(
      <Panel {...head} footer={<Stepper at={at} max={line.uci.length} onGo={setAt} />} actions={<><button className="btn btn-primary flex-1" onClick={() => go(`openings/learn/${line.id}`)}>Learn this line</button><button className="btn flex-1" onClick={() => go(`openings/practice/${line.id}`)}>From memory</button></>}>
        <div className="flex flex-wrap gap-x-1 rounded-lg bg-ink-900 p-2.5 text-sm font-bold leading-relaxed">{line.san.map((s, i) => <button key={i} onClick={() => setAt(i + 1)} className={`rounded px-1 ${i + 1 === at ? 'bg-ink-600 text-white' : 'text-ink-200 hover:text-white'} ${line.trap?.badPly === i ? 'underline decoration-miss decoration-2' : ''}`}>{i % 2 === 0 ? <span className="text-ink-400">{i / 2 + 1}. </span> : ''}{s}</button>)}</div>
        {name && <p className="mt-1.5 text-xs text-ink-300">{name}</p>}
        {line.trap && at > line.trap.badPly && <p className="mt-2 text-sm text-miss"><Explained text={line.trap.text} /></p>}
        {at === line.uci.length && <div className="mt-3 text-sm"><h2 className="font-extrabold">Where this leaves you</h2><ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-200">{lineSummary(ch.fen(), c.color).map((x) => <li key={x}>{x}</li>)}</ul></div>}

        {(t?.more || !t) && <More key={at} className="mt-1">{<p className="text-sm"><Explained text={t?.more ?? c.summary} /></p>}</More>}

        <h2 className="mt-4 font-extrabold">Lines</h2>
        <div className="-mx-1 mt-1">{lines.map((l, i) => (
          <button key={l.id} className={`row ${i === idx ? '!bg-ink-700' : ''}`} aria-current={i === idx} onClick={() => { setIdx(i); setAt(0); }}>
            <Icon name={mastered(l.id) ? 'check' : l.trap ? 'flag' : 'book'} size={26} /><span className="min-w-0 flex-1"><span className="block text-sm font-extrabold">{l.name}</span>{LINE_ABOUT[l.id] && <span className="line-clamp-2 text-xs text-ink-300">{LINE_ABOUT[l.id]}</span>}</span></button>
        ))}</div>
        <div className="mt-2 flex gap-2"><button className="btn btn-sm flex-1" onClick={() => go(`play/line/${line.id}`)}>Play it against a bot</button>
          <button className="btn btn-sm flex-1" disabled={inRep} onClick={() => REP.put({ id: uid(), color: c.color, name: `${c.name}: ${line.name}`, moves: line.uci, source: 'builtin', courseId: c.id, created: Date.now() })}>{inRep ? 'In my repertoire' : 'Add to my repertoire'}</button></div>

        <h2 className="mt-5 font-extrabold">Key ideas</h2><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-200">{c.ideas.map((x) => <li key={x}><Explained text={x} /></li>)}</ul>
        <h2 className="mt-4 font-extrabold">Plans</h2><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-200">{c.plans.map((x) => <li key={x}><Explained text={x} /></li>)}</ul>
        {PROFILES[c.id] && <><h2 className="mb-1.5 mt-5 font-extrabold">What kind of opening is this?</h2><About p={PROFILES[c.id]} /></>}
      </Panel>
    )} />
  );
}
function Games({ c, data }: { c: Course; data: AppData }) {
  const coach = useCoach(data);
  const r = resultsFor(c.id, data.games);
  if (!coach) return <Spinner />;
  const rec = coach.recs.find((x) => x.courseId === c.id);
  if (!r) return <><CoachSays>{rec ? <Explained text={rec.why} /> : `You have not played the ${c.name} as ${c.color === 'w' ? 'White' : 'Black'} yet.`}</CoachSays><button className="btn btn-primary mt-4 w-full" onClick={() => go(`play/line/${c.lines[0].id}`)}>Try it against a bot</button></>;
  const worst = data.ownExercises.filter((e) => e.phase === 'opening' && r.list.some((g) => g.id === e.gameId));
  return (
    <div>
      <div className="flex items-end justify-between"><span className="text-3xl font-extrabold tabular-nums">{Math.round(r.score * 100)}%</span><span className="text-sm text-ink-300">{r.games} game{r.games === 1 ? '' : 's'}</span></div>
      <div className="mt-2"><ResultBar w={r.w} d={r.d} l={r.l} /></div>
      {rec && <div className="mt-4"><CoachSays><Explained text={rec.why} /></CoachSays></div>}
      {worst.length > 0 && <><h2 className="mt-5 font-extrabold">Mistakes to fix</h2><div className="-mx-1">{worst.slice(0, 4).map((e) => <button key={e.id} className="row" onClick={() => go(`training/solve/${e.id}`)}><Icon name="retry" size={24} /><span className="min-w-0 flex-1 truncate text-sm font-bold">{e.title}</span></button>)}</div></>}
      <h2 className="mt-5 font-extrabold">Your games</h2>
      <div className="-mx-1">{r.list.slice(0, 20).map((g) => <GameRow key={g.id} g={g} />)}</div>
    </div>
  );
}
