// GAME REVIEW: a summary (accuracy, moves counted by class, game rating), then
// the game move by move. The coach's one-line comment, the moves and the
// buttons (Best, Retry, Show line, Next) stay beside the board; everything
// longer (deep dive, the same mistake in earlier games, full comparisons)
// opens under "More". Retry keeps asking until the best move is found.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import { AreaChart, Area, XAxis, YAxis, ReferenceLine, ReferenceDot, ResponsiveContainer, Tooltip } from 'recharts';
import { Board, type Arrow } from '../ui/Board';
import { EvalBar } from '../ui/EvalBar';
import { MoveList } from '../ui/MoveList';
import { BoardLayout, Panel, More, PlayerBar, Empty, Spinner, ResultBadge, fmtDate, Modal } from '../ui/common';
import { Icon } from '../ui/Icon';
import { ClassMark } from '../ui/ClassMark';
import { Stepper } from '../ui/Stepper';
import { sameMistakeBefore } from '../analysis/history';
import { LESSONS } from '../data/courses';
import { WEAKNESS } from '../training/themes';
import { useAppData } from '../services/data';
import { useCoach } from '../services/coach';
import { subscribeQueue, analyzeSoon, type QueueStatus } from '../services/analysisQueue';
import { games as G, attempts as AT, srs as SRS } from '../store/db';
import { download } from '../services/importer';
import { levelFor, explainMove } from '../coach/explain';
import { storyFor, type Step } from '../coach/teach';
import { briefMove, gameSummary, ideaShort, outcome, type Comment } from '../coach/brief';
import { judgeTry, tryWords, whyBetter } from '../coach/better';
import { IdeaLab } from '../ui/IdeaLab';
import { AnalysisBoard } from '../ui/AnalysisBoard';
import { CLASS_HEX, CLASS_LABEL, CLASS_MEANING, CLASS_ORDER, badgeFor } from '../ui/classes';
import { WhyBetter } from '../ui/WhyBetter';
import { compareMoves, type Comparison } from '../coach/compare';
import { CoachSays, type Mood } from '../ui/Coach';
import { Explained } from '../ui/Explained';
import { SpeakButton, speak } from '../ui/coachUi';
import { go } from '../services/router';
import { tryMove, uid, sanOf, START_FEN } from '../chess/util';
import { coachEngine } from '../engine/browser';
import { EngineCancelled } from '../engine/uci';
import { gameRating } from '../analysis/ratingModel';
import { shadowAgreement, SHADOW_TARGET } from '../analysis/insights';
import { scoreFor } from '../analysis/strength';
import { nextCard } from '../training/srs';
import { playSound } from '../services/sound';
import { buildHints } from '../coach/hints';
import type { GameRecord, MoveAnalysis, MoveClass } from '../analysis/types';

const ERR: MoveClass[] = ['inaccuracy', 'mistake', 'blunder', 'miss'];
const SERIOUS: MoveClass[] = ['mistake', 'blunder', 'miss'];
const clamp = (cp: number) => Math.max(-6, Math.min(6, cp / 100));
const moveName = (m: MoveAnalysis) => `${Math.floor(m.ply / 2) + 1}${m.color === 'w' ? '.' : '...'}${m.san}`;
type View = { fen: string; last?: [string, string]; arrows?: Arrow[]; highlights?: Record<string, 'hl-good' | 'hl-bad' | 'hl-info'>; badge?: ReturnType<typeof badgeFor>; movable?: 'white' | 'black'; onMove?: (u: string) => void; evalCp?: number | null };

export function GameReviewPage({ id, ply: plyParam }: { id: string; ply?: string }) {
  const [data] = useAppData();
  const coach = useCoach(data);
  const [q, setQ] = useState<QueueStatus | null>(null);
  const game = data?.games.find((g) => g.id === id);
  const [mode, setMode] = useState<'summary' | 'moves' | 'learn'>(plyParam === 'learn' ? 'learn' : plyParam ? 'moves' : 'summary');
  const [ply, setPly] = useState(plyParam && plyParam !== 'learn' ? Number(plyParam) : -1);
  const [view, setView] = useState<View | null>(null);
  const [flip, setFlip] = useState<boolean | null>(null);
  const [lab, setLab] = useState<{ fen: string; intro: string } | null>(null);
  const [explore, setExplore] = useState<{ fen: string; gameMove?: string; initialLine?: string[]; title?: string } | null>(null);
  const [del, setDel] = useState(false);
  const [tool, setTool] = useState<Tool>('none');
  const [said, setSaid] = useState<Said | null>(null);
  useEffect(() => subscribeQueue(setQ), []);
  useEffect(() => { if (game && !game.analysis) analyzeSoon(game.id); }, [game?.id, !!game?.analysis]);
  const fens = useMemo(() => {
    if (!game) return [];
    const c = new Chess(game.startFen ?? START_FEN);
    const out = [c.fen()];
    for (const m of game.moves) { tryMove(c, m); out.push(c.fen()); }
    return out;
  }, [game?.id]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!game || (e.target as HTMLElement).tagName === 'INPUT' || document.querySelector('[data-explorer]') || mode === 'learn') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); setView(null); setTool('none'); setSaid(null); setMode('moves'); setPly((p) => Math.max(-1, p - 1)); }
      if (e.key === 'Home') { e.preventDefault(); setView(null); setTool('none'); setSaid(null); setMode('moves'); setPly(-1); }
      if (e.key === 'End') { e.preventDefault(); setView(null); setTool('none'); setSaid(null); setMode('moves'); setPly(game.moves.length - 1); }
      if (e.key === 'f') setFlip((x) => !(x ?? game.userColor === 'b'));
      if (e.key === 'ArrowRight') { e.preventDefault(); setView(null); setTool('none'); setSaid(null); setMode('moves'); setPly((p) => Math.min(game.moves.length - 1, p + 1)); }
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [game?.id, mode]);
  if (!data) return <div className="p-8"><Spinner /></div>;
  if (!game) return <div className="p-8"><Empty>This game does not exist (it may have been deleted). <a href="#/games" className="underline text-brass-300">Back to games</a></Empty></div>;
  const a = game.analysis;
  const level = levelFor(coach?.skills.anchor.rating ?? data.strength.rating, data.settings.coachLevel);
  const maxLine = coach?.language.maxLine ?? 6;
  const orientation = (flip ?? game.userColor === 'b') ? 'black' : 'white';
  const ma = a && ply >= 0 ? a.moves[ply] : undefined;
  const user = game.userColor;
  const mistakes = a ? a.moves.filter((m) => m.color === user && SERIOUS.includes(m.cls)) : [];
  // Turning points: big swings for either side, your own great/brilliant moves, and their brilliancies.
  const keyMoments = a ? a.moves.filter((m) => m.winLoss >= 10 || m.cls === 'miss' || m.cls === 'brilliant' || (m.cls === 'great' && m.color === user)) : [];

  // What the board shows: a panel's own view, or the game at the selected move.
  const def: View = { fen: fens[ply + 1] ?? fens[0], last: ply >= 0 ? [game.moves[ply].slice(0, 2), game.moves[ply].slice(2, 4)] : undefined, evalCp: ma ? ma.evalAfter : a?.moves[0]?.evalBefore ?? null };
  if (ma) {
    def.badge = badgeFor(ma.uci.slice(2, 4), ma.cls);
    // Bad moves: the answer they allow. The better move stays hidden until you ask, so you can look for it.
    const answer = ma.replyLineUci[0];
    if (ERR.includes(ma.cls) && answer) def.arrows = [{ from: answer.slice(0, 2), to: answer.slice(2, 4), color: 'red' }];
  }
  const v = view ?? def;
  const chart = a ? [{ ply: 0, v: clamp(a.moves[0]?.evalBefore ?? 0) }, ...a.moves.map((m) => ({ ply: m.ply + 1, v: clamp(m.evalAfter) }))] : [];
  const goPly = (p: number) => { setView(null); setTool('none'); setSaid(null); setMode('moves'); setPly(p); window.scrollTo({ top: 0 }); };

  const clockAt = (c: 'w' | 'b') => { if (!game.clocks) return undefined; for (let i = Math.min(ply, game.clocks.length - 1); i >= 0; i--) if ((i % 2 === 0 ? 'w' : 'b') === c && game.clocks[i] !== undefined) return game.clocks[i]; return undefined; };
  const bar = (c: 'w' | 'b') => {
    const me = c === user, clk = clockAt(c);
    return <PlayerBar name={<>{me ? data.settings.playerName || 'You' : game.opponent.name} {(me ? game.userElo : game.opponent.elo) ? <span className="font-normal text-ink-300">({me ? game.userElo : game.opponent.elo})</span> : null}</>}
      sub={me ? undefined : game.opponent.kind === 'ai' ? 'Bot' : undefined} avatar={<Icon name={me ? 'play' : game.opponent.kind === 'ai' ? 'bot' : 'knight'} size={26} />}
      right={clk !== undefined ? <span className={`rounded px-2.5 py-1 text-base font-bold tabular-nums ${c === 'w' ? 'bg-white text-ink-950' : 'bg-ink-950 text-white'}`}>{fmtClock(clk)}</span> : undefined} />;
  };
  const worst = mistakes.slice().sort((x, y) => y.winLoss - x.winLoss)[0];
  const graph = a && (
    <div className="h-14 shrink-0 overflow-hidden rounded bg-ink-900">
      <ResponsiveContainer>
        <AreaChart data={chart} margin={{ top: 0, right: 0, bottom: 0, left: 0 }} onClick={(e) => { const p = (e as { activeLabel?: number })?.activeLabel; if (typeof p === 'number') goPly(p - 1); }}>
          <XAxis dataKey="ply" hide type="number" domain={[0, 'dataMax']} /><YAxis domain={[-6, 6]} hide />
          <Tooltip contentStyle={{ background: '#1c1b18', border: 0, borderRadius: 6, fontSize: 12, color: '#fff' }} formatter={(x) => [(Number(x) > 0 ? '+' : '') + Number(x).toFixed(1), 'Eval']} labelFormatter={(l) => `Move ${Math.ceil(Number(l) / 2)}`} />
          <Area type="monotone" dataKey="v" stroke="none" fill="#fff" fillOpacity={0.95} baseValue={-6} isAnimationActive={false} />
          <ReferenceLine y={0} stroke="#8b8987" strokeWidth={1} />
          {ply >= 0 && <ReferenceLine x={ply + 1} stroke="#81b64c" strokeWidth={2} />}
          {keyMoments.map((m) => <ReferenceDot key={m.ply} x={m.ply + 1} y={clamp(m.evalAfter)} r={3.5} fill={CLASS_HEX[m.cls]} stroke="none" />)}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
  const more = (
    <div className="flex flex-wrap gap-1.5">
      <button className="btn btn-sm" onClick={() => setExplore({ fen: v.fen, gameMove: mode === 'moves' ? game.moves[ply + 1] : undefined })}><Icon name="analysis" size={18} />Analyse</button>
      <button className="btn btn-sm" onClick={() => go(`coach/${encodeURIComponent(v.fen)}`)}><Icon name="chat" size={18} />Ask the coach</button>
      {worst && <button className="btn btn-sm" onClick={() => go(`play/from/${encodeURIComponent(worst.fenBefore)}/${game.opponent.elo ?? ''}/${user}`)} title="Play on from just before your worst mistake, against a bot near your opponent's rating"><Icon name="cycle" size={18} />Replay from your worst move</button>}
      <button className="btn btn-sm" onClick={() => setFlip(orientation === 'white')}>Flip board</button>
      <button className="btn btn-sm" onClick={() => download(`game-${game.id}.pgn`, game.pgn)}>Download PGN</button>
      {game.url && <a className="btn btn-sm" href={game.url} target="_blank" rel="noreferrer">See on Chess.com</a>}
      <button className="btn btn-sm btn-ghost" onClick={() => setDel(true)}>Delete</button>
    </div>
  );
  const nextKey = keyMoments.find((k) => k.ply > ply);
  const top = orientation === 'white' ? 'b' : 'w', bottom = top === 'w' ? 'b' : 'w';
  return (
    <>
      <BoardLayout phoneBoard={mode !== 'summary'}
        above={bar(top)} below={bar(bottom)}
        board={(
          <div className="flex w-full gap-1.5 wide:gap-2">
            <EvalBar cp={v.evalCp ?? null} flipped={orientation === 'black'} />
            <div className="min-w-0 flex-1"><Board fen={v.fen} orientation={orientation} movable={v.movable ?? 'none'} onMove={v.onMove} lastMove={v.last} arrows={v.arrows} highlights={v.highlights} badge={v.badge} theme={data.settings.boardTheme} coords={data.settings.showCoords} /></div>
          </div>
        )}
        coach={!a ? undefined : mode === 'summary' ? <SummaryCoach g={game} />
          : mode === 'moves' ? (ma ? <Says c={said ?? briefMove(ma, user)} k={said ? said.k : ma.cls} voice={data.settings.voice} /> : <CoachSays size={48} text="This is the starting position. Press the arrow to begin." />)
            : <Says c={said ?? { headline: 'Learn from your mistakes.', body: '', mood: 'neutral', tone: 'good' }} k={said?.k} />}
        panel={(() => {
          const panel = (body: ReactNode, footer?: ReactNode) => (
            <Panel title="Game Review" icon="review" back="games" right={<ResultBadge result={game.result} color={user} />}
              tabs={a ? [{ id: 'summary', label: 'Summary', icon: 'chart' }, { id: 'moves', label: 'Moves', icon: 'knight' }, ...(mistakes.length ? [{ id: 'learn', label: `Mistakes (${mistakes.length})`, icon: 'retry' as const }] : [])] : undefined}
              tab={mode} onTab={(t) => { setView(null); setTool('none'); setSaid(null); setMode(t as typeof mode); if (t === 'moves' && ply < 0) setPly(0); window.scrollTo({ top: 0 }); }} footer={footer}>{body}</Panel>
          );
          if (!a) return panel(<div className="flex items-center gap-3 text-sm"><Spinner /> {q?.gameId === game.id ? `Reviewing this game: ${q.done} of ${q.total} positions` : 'Waiting for its turn to be reviewed…'}</div>);
          if (mode === 'summary') return panel(<Summary g={game} graph={graph} allGames={data.games} keyMoments={keyMoments} onPick={goPly} more={more} />, <button className="btn btn-primary btn-lg w-full" onClick={() => goPly(0)}>Start Review</button>);
          if (mode === 'learn') return <LearnMistakes g={game} games={data.games} list={mistakes} setView={setView} setSaid={setSaid} level={level} panel={panel} onExit={() => { setMode('summary'); setView(null); setSaid(null); }} />;
          const next = nextKey ? <button className="btn btn-primary flex-1" onClick={() => goPly(nextKey.ply)}>Next</button> : <button className="btn btn-primary flex-1" onClick={() => { setView(null); setTool('none'); setSaid(null); setMode('summary'); }}>Finish</button>;
          return panel(
            <div className="flex min-h-full flex-col gap-2">
              <div className="h-[150px] shrink-0 wide:h-auto wide:min-h-[120px] wide:max-h-[60vh] wide:flex-1 wide:shrink wide:basis-0"><MoveList sans={game.sans} current={ply} classes={a.moves.map((m) => m.cls)} onSelect={goPly} /></div>
              {graph}
              <More key={ply}>
                {ma && <MoreAbout g={game} games={data.games} m={ma} maxLine={maxLine} level={level} setView={setView}
                  onExplore={(line) => setExplore({ fen: ma.fenBefore, gameMove: ma.uci, initialLine: line, title: `${moveName(ma)}: try it yourself` })}
                  onLab={() => setLab({ fen: ma.fenBefore, intro: `Move ${Math.floor(ma.ply / 2) + 1}: in the game ${ma.color === user ? 'you' : 'your opponent'} played ${ma.san}. Try any move and I'll show you what happens.` })} />}
                {more}
              </More>
            </div>,
            <div className="space-y-1.5">
              {ma ? <MoveTools key={ma.ply} m={ma} mine={ma.color === user} user={user} tool={tool} setTool={setTool} setView={setView} setSaid={setSaid} maxLine={maxLine} next={next} /> : <div className="flex">{next}</div>}
              <Stepper keys={false} at={ply} min={-1} max={game.moves.length - 1} onGo={goPly} />
            </div>,
          );
        })()}
      />
      {lab && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-ink-950/95 backdrop-blur p-2 sm:p-6">
          <div><IdeaLab fen={lab.fen} level={level} theme={data.settings.boardTheme} coords={data.settings.showCoords} onClose={() => setLab(null)} intro={lab.intro} /></div>
        </div>
      )}
      {explore && (
        <div data-explorer className="fixed inset-0 z-40 overflow-y-auto bg-ink-950/95 backdrop-blur p-2 sm:p-6">
          <div><AnalysisBoard fen={explore.fen} gameMove={explore.gameMove} initialLine={explore.initialLine} orientation={orientation} theme={data.settings.boardTheme} coords={data.settings.showCoords}
            title={explore.title ?? 'Analyse from here'} onClose={() => setExplore(null)} /></div>
        </div>
      )}
      <Modal open={del} onClose={() => setDel(false)} title="Delete this game?">
        <p className="text-sm text-ink-300">The game and its analysis are removed from your history and all your ratings.</p>
        <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={() => setDel(false)}>Cancel</button><button className="btn btn-primary" onClick={async () => { await G.del(game.id); go('games'); }}>Delete</button></div>
      </Modal>
    </>
  );
}
const fmtClock = (ms: number) => { const t = Math.max(0, Math.round(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`; };

// ---------------------------------------------------------------- Summary
function phaseGrade(acc: number): MoveClass { return acc >= 92 ? 'best' : acc >= 84 ? 'excellent' : acc >= 74 ? 'good' : acc >= 62 ? 'inaccuracy' : 'mistake'; }
function SummaryCoach({ g }: { g: GameRecord }) {
  const a = g.analysis!, u = g.userColor, o = u === 'w' ? 'b' : 'w', s = scoreFor(g);
  const count = (k: MoveClass) => a.moves.filter((m) => m.color === u && m.cls === k).length;
  const worst = (['opening', 'middlegame', 'endgame'] as const).filter((p) => a.phases[p].moves >= 4).sort((x, y) => a.phases[x].accuracy - a.phases[y].accuracy)[0];
  const sum = gameSummary({ won: s === 1 ? true : s === 0 ? false : null, acc: a.accuracy[u], oppAcc: a.accuracy[o], rating: 0, blunders: a.counts[u].blunder, misses: a.counts[u].miss, brilliant: count('brilliant'), great: count('great'), worstPhase: worst && a.phases[worst].accuracy < 80 ? worst : undefined });
  return <CoachSays mood={sum.mood} size={48} text={sum.text} />;
}
function Summary({ g, graph, keyMoments, onPick, allGames, more }: { g: GameRecord; graph: ReactNode; keyMoments: MoveAnalysis[]; onPick: (p: number) => void; allGames?: GameRecord[]; more: ReactNode }) {
  const a = g.analysis!;
  const u = g.userColor, o = u === 'w' ? 'b' : 'w';
  const n = (c: 'w' | 'b') => a.moves.filter((m) => m.color === c && m.cls !== 'forced').length;
  const count = (c: 'w' | 'b', k: MoveClass) => a.moves.filter((m) => m.color === c && m.cls === k).length;
  const gr = (c: 'w' | 'b') => gameRating(a.accuracy[c], n(c), c === u ? g.userElo : g.opponent.elo);
  const sh = shadowAgreement(g);
  const others = (allGames ?? []).filter((x) => x.analysis && x.id !== g.id).slice(-30);
  const avgAcc = others.length >= 3 ? others.reduce((t, x) => t + x.analysis!.accuracy[x.userColor], 0) / others.length : null;
  const acc = (c: 'w' | 'b') => <span className={`grid h-12 place-items-center rounded text-xl font-extrabold tabular-nums ${c === 'w' ? 'bg-white text-ink-950' : 'bg-ink-950 text-white'}`}>{a.accuracy[c].toFixed(1)}</span>;
  const row = 'grid grid-cols-[minmax(0,1fr)_4.5rem_1.75rem_4.5rem] items-center gap-2 text-sm';
  return (
    <>
      {graph}
      <div className="mt-3 space-y-1">
        <div className={`${row} text-xs font-bold text-ink-300`}><span /><span className="text-center">You</span><span /><span className="truncate text-center">{g.opponent.name}</span></div>
        <div className={row}><span className="font-bold">Accuracy{avgAcc !== null && <span className="block text-xs font-normal text-ink-300">you average {avgAcc.toFixed(0)}</span>}</span>{acc(u)}<span />{acc(o)}</div>
        {g.siteAccuracy && <div className={`${row} text-ink-300`}><span>On Chess.com</span><span className="text-center tabular-nums">{g.siteAccuracy[u]?.toFixed(1) ?? '–'}</span><span /><span className="text-center tabular-nums">{g.siteAccuracy[o]?.toFixed(1) ?? '–'}</span></div>}
      </div>
      <div className="mt-3 border-t border-ink-700 pt-3">
        {CLASS_ORDER.map((k) => {
          const cu = count(u, k), co = count(o, k);
          if (!cu && !co && !['best', 'mistake', 'blunder', 'inaccuracy'].includes(k)) return null;
          const first = a.moves.find((m) => m.color === u && m.cls === k);
          return (
            <button key={k} disabled={!first} onClick={() => first && onPick(first.ply)} className={`${row} w-full rounded py-1 text-left enabled:hover:bg-ink-800`} title={CLASS_MEANING[k]}>
              <span className="font-bold text-ink-200">{CLASS_LABEL[k]}</span><span className={`text-center text-base font-extrabold tabular-nums cls-${k}`}>{cu}</span><ClassMark k={k} /><span className={`text-center text-base font-extrabold tabular-nums cls-${k}`}>{co}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 space-y-1.5 border-t border-ink-700 pt-3">
        <div className={row}><span className="font-bold">Game rating</span><span className="rounded bg-white py-1 text-center font-extrabold text-ink-950 tabular-nums">{gr(u)}</span><span /><span className="rounded bg-ink-950 py-1 text-center font-extrabold tabular-nums">{gr(o)}</span></div>
        {(['opening', 'middlegame', 'endgame'] as const).map((p) => {
          const ph = a.phases[p];
          return <div key={p} className={row}><span className="font-bold capitalize text-ink-200">{p}</span><span className="grid place-items-center" title={ph.moves ? `${ph.accuracy.toFixed(0)}% accuracy` : undefined}>{ph.moves ? <ClassMark k={phaseGrade(ph.accuracy)} /> : <span className="text-ink-400">–</span>}</span><span /><span className="text-center text-xs text-ink-300 tabular-nums">{ph.moves ? `${ph.accuracy.toFixed(0)}%` : ''}</span></div>;
        })}
      </div>
      <More className="mt-3 border-t border-ink-700 pt-2" label="Key moments and more">
        <p className="text-xs text-ink-300">{fmtDate(g.date)}{g.timeClass ? ` · ${g.timeClass}` : ''} · {g.opening?.name ?? 'Opening not identified'}{g.termination ? ` · ${g.termination}` : ''}</p>
        {sh !== null && <div className={row} title={`How many of your moves a 2500 player would also play. They manage about ${SHADOW_TARGET}% themselves.`}><span className="font-bold text-ink-200">2500 Shadow</span><span className="text-center font-extrabold tabular-nums">{sh}%</span></div>}
      {keyMoments.length > 0 && <><h2 className="font-extrabold">Key moments</h2><div className="-mx-1 mt-1">{keyMoments.slice(0, 10).map((m) => (
        <button key={m.ply} onClick={() => onPick(m.ply)} className="flex w-full items-center gap-2.5 rounded px-1.5 py-1.5 text-left text-sm hover:bg-ink-800"><ClassMark k={m.cls} size={22} /><span className="w-20 shrink-0 font-extrabold">{moveName(m)}</span><span className="truncate text-ink-300">{m.color === u ? 'You' : 'They'}: {CLASS_LABEL[m.cls].toLowerCase()}{ERR.includes(m.cls) ? `, best was ${m.bestSan}` : ''}</span></button>
      ))}</div></>}
      {a.lessons.length > 0 && <><h2 className="font-extrabold">What this game teaches</h2><ul className="mt-1 space-y-2 text-sm text-ink-200">{a.lessons.map((l) => <li key={l.key}><Explained text={l.text} /></li>)}</ul></>}
        {more}
      </More>
    </>
  );
}

// ---------------------------------------------------------------- One move
function storedComparison(m: MoveAnalysis): Comparison | null {
  if (!m.bestUci || m.bestUci === m.uci) return null;
  const sign = m.color === 'w' ? 1 : -1;
  const best = { uci: m.bestUci, san: m.bestSan, cp: m.bestCp ?? m.evalBefore * sign, pv: m.bestLineUci.length ? m.bestLineUci : [m.bestUci] };
  const mine = { uci: m.uci, san: m.san, cp: m.evalAfter * sign, pv: [m.uci, ...m.replyLineUci] };
  try { return compareMoves(m.fenBefore, best, mine); } catch { return null; }
}
type Tool = 'none' | 'retry' | 'best' | 'line';
type Said = Comment & { k?: MoveClass };
/** The coach's bubble: verdict in bold, then one reason. */
function Says({ c, k, voice }: { c: Comment; k?: MoveClass; voice?: boolean }) {
  const text = `${c.headline} ${c.body}`.trim();
  useEffect(() => { if (voice) speak(text); }, [text]);
  return (
    <div className="flex items-start gap-1">
      <CoachSays className="flex-1" mood={c.mood} size={48}>
        <div className="flex items-start gap-2">{k && <ClassMark k={k} size={22} />}<span className="min-w-0"><b className={k ? `cls-${k}` : ''}>{c.headline}</b> <Explained text={c.body} /></span></div>
      </CoachSays>
      <SpeakButton text={text} />
    </div>
  );
}
const arrow = (u: string, color: Arrow['color']): Arrow => ({ from: u.slice(0, 2), to: u.slice(2, 4), color });
/** Why the best move beats the one played, from the stored lines. */
function storedWhy(m: MoveAnalysis) {
  const sign = m.color === 'w' ? 1 : -1;
  const mine = { uci: m.uci, san: m.san, cp: m.evalAfter * sign, pv: [m.uci, ...m.replyLineUci] };
  try { return whyBetter(m.fenBefore, { uci: m.bestUci, san: m.bestSan, cp: Math.max(mine.cp, m.bestCp ?? m.evalBefore * sign), pv: m.bestLineUci.length ? m.bestLineUci : [m.bestUci] }, mine).full; } catch { return ''; }
}

/** The buttons under the moves: Best, Retry, Show line, Next. They speak through the coach and draw on the board. */
function MoveTools({ m, mine, user, tool, setTool, setView, setSaid, maxLine, next }: { m: MoveAnalysis; mine: boolean; user: 'w' | 'b'; tool: Tool; setTool: (t: Tool) => void; setView: (v: View | null) => void; setSaid: (s: Said | null) => void; maxLine: number; next: ReactNode }) {
  const better = m.bestUci !== m.uci && !['best', 'book', 'forced', 'brilliant', 'great'].includes(m.cls);
  const [found, setFound] = useState(false); // you know the best move now: "Show line" plays that one
  const [step, setStep] = useState(0);
  const useBest = better && (found || !m.replyLineUci.length);
  const from = useBest ? m.fenBefore : m.fenAfter, line = (useBest ? m.bestLineUci : m.replyLineUci).slice(0, Math.max(3, maxLine));
  const reset = () => { setTool('none'); setView(null); setSaid(null); };
  function best() {
    if (tool === 'best') return reset();
    setTool('best'); setFound(true);
    setView({ fen: m.fenBefore, arrows: [arrow(m.bestUci, 'green')], evalCp: m.evalBefore });
    setSaid({ headline: `${m.bestSan} is best.`, body: storedWhy(m).replace(`${m.bestSan} is better. `, ''), mood: 'neutral', tone: 'best', k: 'best' });
  }
  function show(n: number) {
    setTool('line'); setStep(n);
    const c = new Chess(from); let before = from, last: [string, string] | undefined;
    for (const u of line.slice(0, n)) { before = c.fen(); tryMove(c, u); last = [u.slice(0, 2), u.slice(2, 4)]; }
    const nx = line[n], u = line[n - 1];
    setView({ fen: c.fen(), last, arrows: nx ? [arrow(nx, new Chess(c.fen()).turn() === user ? 'green' : 'red')] : [], evalCp: null });
    if (n === 0) setSaid({ headline: useBest ? `The line after ${m.bestSan}.` : `What happens after ${m.san}.`, body: 'Step through it.', mood: 'neutral', tone: 'good' });
    else {
      const byUser = new Chess(before).turn() === user;
      const o = outcome(from, line), mover = new Chess(from).turn() === user;
      const end = n === line.length && o.delta ? ` In the end ${mover ? 'you' : 'they'} ${o.delta > 0 ? 'win' : 'lose'} ${o.text.replace(/^(wins|loses) /, '')}.` : '';
      setSaid({ headline: `${sanOf(before, u)}.`, body: ideaShort(before, u, byUser) + end, mood: 'neutral', tone: 'good' });
    }
  }
  if (tool === 'retry') return <Retry m={m} setView={setView} setSaid={setSaid} onFound={() => setFound(true)} done={<><button className="btn flex-1" onClick={() => show(0)}>Show line</button>{next}</>} onClose={reset} />;
  if (tool === 'line') return (
    <div className="flex gap-1.5"><button className="btn flex-1" disabled={step <= 0} onClick={() => show(step - 1)}>Back</button><button className="btn btn-primary flex-1" disabled={step >= line.length} onClick={() => show(step + 1)}>Next move</button><button className="btn flex-1" onClick={reset}>Done</button></div>
  );
  return (
    <div className="tools flex gap-1.5">
      {better && <button className={`btn flex-1 !px-2 ${tool === 'best' ? '!bg-ink-600' : ''}`} aria-pressed={tool === 'best'} onClick={best}><Icon name="star" size={18} />Best</button>}
      {better && mine && <button className="btn flex-1 !px-2" onClick={() => { setSaid(null); setTool('retry'); }}><Icon name="retry" size={18} />Retry</button>}
      {line.length > 0 && <button className="btn flex-1 !px-2 whitespace-nowrap" onClick={() => show(0)}>Show line</button>}
      {next}
    </div>
  );
}

/** Behind "More": the deep dive, the same mistake in earlier games, and the full comparison. */
function MoreAbout({ g, games, m, maxLine, level, setView, onExplore, onLab }: { g: GameRecord; games: GameRecord[]; m: MoveAnalysis; maxLine: number; level: ReturnType<typeof levelFor>; setView: (v: View | null) => void; onExplore: (line?: string[]) => void; onLab: () => void }) {
  const [deep, setDeep] = useState(false);
  const mine = m.color === g.userColor;
  const cmp = useMemo(() => (ERR.includes(m.cls) || m.cls === 'good' ? storedComparison(m) : null), [m.ply]);
  return (
    <>
      <Before games={games} g={g} m={m} />
      {mine && SERIOUS.includes(m.cls) && <button className="btn btn-sm" aria-expanded={deep} onClick={() => { setDeep(!deep); setView(null); }}><Icon name="learn" size={18} />Deep dive</button>}
      {deep && <DeepDive g={g} m={m} level={level} maxLine={maxLine} setView={setView} onLab={onLab} onExplore={() => onExplore()} />}
      {cmp && !cmp.equal && <WhyBetter c={cmp} />}
      {m.timeMs !== undefined && mine && <p className="text-xs text-ink-400">You spent {(m.timeMs / 1000).toFixed(0)}s on this move{g.clocks?.[m.ply] !== undefined ? `, ${Math.floor(g.clocks[m.ply] / 60000)}:${String(Math.floor((g.clocks[m.ply] % 60000) / 1000)).padStart(2, '0')} left` : ''}.</p>}
    </>
  );
}

/** The same mistake in your earlier games, and the lesson and puzzles that fix it. */
function Before({ games, g, m }: { games: GameRecord[]; g: GameRecord; m: MoveAnalysis }) {
  const past = useMemo(() => sameMistakeBefore(games, g, m), [games, g.id, m.ply]);
  if (!past) return null;
  const w = WEAKNESS[past.key];
  const lesson = LESSONS.find((l) => l.fixes.includes(past.key) && l.kind !== 'endgame') ?? LESSONS.find((l) => l.fixes.includes(past.key));
  return (
    <div className="rounded-lg bg-ink-900 p-3 text-sm">
      <p className="font-extrabold">You have done this before</p>
      <p className="mt-0.5 text-ink-200">{w?.label ?? 'This kind of mistake'}: {past.count} time{past.count === 1 ? '' : 's'} in {past.games} earlier game{past.games === 1 ? '' : 's'}.</p>
      <div className="mt-1.5">{past.recent.map((x) => <a key={x.gameId + x.ply} href={`#/review/${x.gameId}/${x.ply}`} className="flex justify-between gap-2 rounded px-1.5 py-1 hover:bg-ink-800"><span className="truncate"><b>{x.san}</b> against {x.opponent}</span><span className="shrink-0 text-xs text-ink-300">{fmtDate(x.date)}</span></a>)}</div>
      <div className="mt-2 flex flex-wrap gap-1.5">{lesson && <button className="btn btn-sm" onClick={() => go(`learn/lesson/${lesson.id}`)}><Icon name="learn" size={18} />{lesson.title}</button>}<button className="btn btn-sm" onClick={() => go(`training/session/weakness/${past.key}`)}><Icon name="puzzle" size={18} />Practise it</button></div>
    </div>
  );
}
function StoryList({ steps, at, onPick, tone }: { steps: Step[]; at: number; onPick: (n: number) => void; tone: 'good' | 'bad' }) {
  return (
    <ol className="mt-1 space-y-1">
      {steps.map((st, j) => (
        <li key={j} role="button" tabIndex={0} onClick={() => onPick(j + 1)} onKeyDown={(e) => e.key === 'Enter' && onPick(j + 1)} className={`cursor-pointer w-full text-left rounded-md px-2 py-1 text-sm ${j + 1 === at ? (tone === 'bad' ? 'bg-blunder/15 text-ink-100' : 'bg-good/15 text-ink-100') : 'text-ink-300 hover:bg-ink-800'}`}>
          <span className="font-mono text-xs text-ink-500 mr-1.5">{j + 1}.</span><Explained text={st.text} /></li>
      ))}
    </ol>
  );
}

/** Deep dive on one of your mistakes: why it fails, the better line, the lesson, then try your own idea. */
function DeepDive({ g, m, level, maxLine, setView, onLab, onExplore }: { g: GameRecord; m: MoveAnalysis; level: ReturnType<typeof levelFor>; maxLine: number; setView: (v: View | null) => void; onLab: () => void; onExplore: () => void }) {
  const [step, setStep] = useState(0);
  const [lineStep, setLineStep] = useState(0);
  const ex = useMemo(() => explainMove(m, level), [m.ply]);
  const mineStory = useMemo(() => storyFor(m.fenBefore, [m.uci, ...m.replyLineUci].slice(0, maxLine), m.color, level), [m.ply]);
  const bestStory = useMemo(() => storyFor(m.fenBefore, m.bestLineUci.slice(0, maxLine), m.color, level), [m.ply]);
  useEffect(() => {
    if (step === 0) { setView({ fen: m.fenBefore, arrows: m.threatUci ? [{ from: m.threatUci.slice(0, 2), to: m.threatUci.slice(2, 4), color: 'yellow' }] : [], evalCp: m.evalBefore }); return; }
    const s = step === 1 ? mineStory : step === 2 ? bestStory : null;
    if (!s || !s.steps.length) { setView({ fen: m.fenBefore }); return; }
    const i = Math.min(lineStep, s.steps.length) - 1;
    const st = s.steps[Math.max(0, i)];
    const nx = s.steps[i + 1];
    setView({ fen: i < 0 ? m.fenBefore : st.fenAfter, last: i < 0 ? undefined : [st.uci.slice(0, 2), st.uci.slice(2, 4)], arrows: nx ? [{ from: nx.uci.slice(0, 2), to: nx.uci.slice(2, 4), color: step === 1 ? 'red' : 'green' }] : [], evalCp: null });
  }, [step, lineStep, m.ply]);
  const STEPS = ['The position', 'Why it fails', 'The better move', 'The lesson'];
  return (
    <div className="rounded-lg bg-ink-900 p-3">
      <div className="mb-3 grid grid-cols-4 gap-1">{STEPS.map((s, i) => <button key={s} onClick={() => { setStep(i); setLineStep(1); }} className={`rounded-md px-1 py-1 text-[11px] font-semibold ${i === step ? 'bg-brass-500/25 text-brass-300' : 'bg-ink-800 text-ink-400 hover:text-ink-200'}`}>{s}</button>)}</div>
      <div className="text-sm leading-relaxed text-ink-200 min-h-[100px]">
        {step === 0 && <><p>It's your move as {m.color === 'w' ? 'White' : 'Black'}.{m.threatUci ? <> Your opponent is threatening <b>{m.threatSan}</b> (yellow arrow).</> : null}</p><p className="mt-2 text-ink-300">Before looking: what are all the checks, captures and threats, for you and for them?</p></>}
        {step === 1 && <><p className="font-semibold text-ink-100"><Explained text={m.tags[0]?.why ?? ex.problemShort} /></p><StoryList steps={mineStory.steps} at={lineStep} onPick={setLineStep} tone="bad" /><p className="mt-2">In the end <b className="text-blunder">{mineStory.result}</b>.</p></>}
        {step === 2 && <><p className="font-semibold text-ink-100"><Explained text={`The better move was ${m.bestSan}.${ex.bestIdea ? ` ${ex.bestIdea}` : ''}`} /></p><StoryList steps={bestStory.steps} at={lineStep} onPick={setLineStep} tone="good" /><p className="mt-2">That way <b className="text-good">{bestStory.result}</b>.</p></>}
        {step === 3 && <><p className="font-semibold text-ink-100"><Explained text={ex.concept} /></p><p className="mt-2 text-ink-300">How to spot it next time: <Explained text={ex.recognize} /></p></>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {step < 3 ? <button className="btn btn-primary btn-sm" onClick={() => { setStep(step + 1); setLineStep(1); }}>Next</button> : <button className="btn btn-primary btn-sm" onClick={onLab}>Try your own ideas</button>}
        {(step === 1 || step === 2) && <button className="btn btn-sm" onClick={onLab}>What if I play something else?</button>}
        <button className="btn btn-sm btn-ghost" onClick={onExplore}>Analysis board</button>
      </div>
      {void g}
    </div>
  );
}

// ---------------------------------------------------------------- Retry
/** Play the position again until you find the best move. A sound move is never "wrong": the coach says there is a better one. */
function Retry({ m, setView, setSaid, done, onClose, onFound, onResult }: { m: MoveAnalysis; setView: (v: View | null) => void; setSaid: (s: Said | null) => void; done: ReactNode; onClose?: () => void; onFound?: () => void; onResult?: (firstTry: boolean) => void }) {
  const [state, setState] = useState<'try' | 'checking' | 'right' | 'shown'>('try');
  const hint = useRef(0), missed = useRef(false), token = useRef(0);
  const [, redraw] = useState(0);
  const color = m.color === 'w' ? 'white' : 'black';
  const hints = useMemo(() => buildHints(m.fenBefore, m.bestUci), [m.ply]);
  const say = (headline: string, body: string, mood: Mood, k?: MoveClass) => setSaid({ headline, body, mood, tone: k ?? 'good', k });
  const show = (extra: Partial<View> = {}) => setView({ fen: m.fenBefore, movable: color, onMove: check, evalCp: m.evalBefore, ...extra });
  useEffect(() => {
    const t = ++token.current;
    show(); say(`You played ${m.san}.`, 'Find a better move.', 'thinking');
    return () => { if (token.current >= t) token.current++; setView(null); };
  }, [m.ply]);
  async function check(uci: string) {
    const t = ++token.current;
    const after = new Chess(m.fenBefore);
    const mv = tryMove(after, uci);
    if (!mv) return;
    setView({ fen: after.fen(), last: [uci.slice(0, 2), uci.slice(2, 4)], evalCp: null });
    setState('checking'); say(`${mv.san}?`, 'Let me check.', 'thinking');
    try {
      const r = await judgeTry(coachEngine, m.fenBefore, m.bestUci, uci);
      if (t !== token.current) return;
      playSound(r.verdict === 'bad' ? 'bad' : 'good');
      const badge = badgeFor(uci.slice(2, 4), r.verdict === 'best' ? 'best' : r.verdict === 'good' ? 'good' : 'mistake');
      setView({ fen: after.fen(), last: [uci.slice(0, 2), uci.slice(2, 4)], evalCp: null, badge });
      if (r.verdict === 'best') {
        setState('right');
        say(`${mv.san} is best!`, uci === m.bestUci ? storedWhy(m).replace(`${m.bestSan} is better. `, '') : `It is as good as ${m.bestSan}.`, 'happy', 'best');
        onFound?.(); onResult?.(!missed.current && !hint.current);
        return;
      }
      const w = tryWords(r);
      if (uci === m.uci) w.headline = `${mv.san} is what you played in the game.`;
      say(w.headline, w.body, r.verdict === 'good' ? 'neutral' : 'concerned', r.verdict === 'good' ? 'good' : 'mistake');
      if (r.verdict === 'bad' && !missed.current) { missed.current = true; onResult?.(false); }
      setTimeout(() => { if (t === token.current) { setState('try'); show(); } }, 1300);
    } catch (e) {
      if (e instanceof EngineCancelled || t !== token.current) return;
      setState('try'); show(); say('I could not check that move.', 'Try it once more.', 'neutral');
    }
  }
  function giveHint() {
    const h = hints[hint.current++];
    show({ highlights: h.highlights, arrows: h.arrow ? [{ ...h.arrow, color: 'blue' }] : [] });
    say('Hint.', h.text, 'thinking'); redraw((n) => n + 1);
  }
  function answer() {
    token.current++; setState('shown'); onFound?.(); onResult?.(false);
    setView({ fen: m.fenBefore, arrows: [arrow(m.bestUci, 'green')], evalCp: m.evalBefore });
    say(`${m.bestSan} was the move.`, storedWhy(m).replace(`${m.bestSan} is better. `, ''), 'neutral', 'best');
  }
  if (state === 'right' || state === 'shown') return <div className="flex gap-1.5">{done}</div>;
  return (
    <div className="tools flex gap-1.5">
      <button className="btn flex-1" disabled={state === 'checking' || hint.current >= hints.length} onClick={giveHint}><Icon name="bulb" size={18} />Hint</button>
      <button className="btn flex-1 whitespace-nowrap" onClick={answer}>Show answer</button>
      {onClose && <button className="btn flex-1" onClick={onClose}>Close</button>}
    </div>
  );
}

/** Learn from mistakes: every serious mistake of yours, one after another. */
function LearnMistakes({ g, games, list, setView, setSaid, level, onExit, panel }: { g: GameRecord; games: GameRecord[]; list: MoveAnalysis[]; setView: (v: View | null) => void; setSaid: (s: Said | null) => void; level: ReturnType<typeof levelFor>; onExit: () => void; panel: (body: ReactNode, footer?: ReactNode) => ReactNode }) {
  const [i, setI] = useState(0);
  const [results, setResults] = useState<Record<number, boolean>>({});
  const t0 = useRef(Date.now());
  const m = list[i];
  useEffect(() => { t0.current = Date.now(); }, [i]);
  const ok = Object.values(results).filter(Boolean).length;
  useEffect(() => { if (!m) setSaid({ headline: `You found ${ok} of ${list.length} on the first try.`, body: ok === list.length ? 'Well done!' : 'The ones you missed come back in your reviews.', mood: ok === list.length ? 'cool' : 'happy', tone: 'good' }); }, [!m]);
  async function record(first: boolean) {
    if (results[m.ply] !== undefined) return;
    setResults((r) => ({ ...r, [m.ply]: first }));
    const exId = `game-${g.id}-${m.ply}`;
    const card = await SRS.get(exId);
    await SRS.put(nextCard(card, exId, first, Date.now() - t0.current));
    await AT.add({ id: uid(), exerciseId: exId, date: Date.now(), success: first, timeMs: Date.now() - t0.current, theme: 'own', kind: 'own_mistake', rating: 1300, hints: 0, mode: 'review' });
  }
  const dots = <div className="flex flex-wrap gap-1">{list.map((x, j) => <span key={x.ply} className={`h-3 w-3 rounded-full ${results[x.ply] === true ? 'bg-good' : results[x.ply] === false ? 'bg-blunder' : j === i ? 'bg-brass-400' : 'bg-ink-600'}`} />)}</div>;
  if (!m) return panel(
    <div className="space-y-3">{dots}
      <div className="flex flex-wrap gap-2"><button className="btn" onClick={() => { setI(0); setResults({}); }}>Do them again</button>
        {list.find((x) => x.tags[0]) && <button className="btn" onClick={() => go(`training/session/weakness/${list.find((x) => x.tags[0])!.tags[0].key}`)}>Practise similar positions</button>}</div>
    </div>, <button className="btn btn-primary btn-lg w-full" onClick={onExit}>Back to summary</button>);
  const skip = <button className="btn btn-primary flex-1" onClick={() => { setView(null); setSaid(null); setI(i + 1); }}>{i + 1 < list.length ? 'Next mistake' : 'Finish'}</button>;
  return panel(
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3"><span className="shrink-0 text-sm font-bold">Mistake {i + 1} of {list.length}</span>{dots}</div>
      <p className="text-sm text-ink-300">Move {Math.floor(m.ply / 2) + 1}. {m.threatUci ? 'Careful, they have a threat.' : 'Look at checks, captures and threats.'}</p>
      {results[m.ply] !== undefined && <More key={m.ply} label="What to learn from it"><p className="rounded-lg bg-ink-900 p-3 text-sm text-ink-200"><Explained text={explainMove(m, level).concept} /></p><Before games={games} g={g} m={m} /></More>}
      <div className="flex gap-2"><button className="btn btn-sm btn-ghost" onClick={() => { setView(null); setSaid(null); setI(i + 1); }}>Skip</button><button className="btn btn-sm btn-ghost" onClick={onExit}>Back to summary</button></div>
    </div>,
    <Retry key={m.ply} m={m} setView={setView} setSaid={setSaid} onResult={(first) => void record(first)} done={skip} />,
  );
}
