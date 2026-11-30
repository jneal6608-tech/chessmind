// GAME REVIEW, the Chess.com way: a coach summary (accuracy, estimated game
// rating, every move counted by class, phase grades, key moments), then the
// game move by move with the coach explaining each one, "Best" and "Retry"
// on every mistake, "Learn from mistakes" to replay all of yours, and a deep
// dive (why it fails / the better line / the lesson / try your own idea).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { AreaChart, Area, XAxis, YAxis, ReferenceLine, ResponsiveContainer, Tooltip } from 'recharts';
import { Board, type Arrow } from '../ui/Board';
import { EvalBar } from '../ui/EvalBar';
import { MoveList } from '../ui/MoveList';
import { Card, Empty, Spinner, ResultBadge, fmtDate, Modal } from '../ui/common';
import { useAppData } from '../services/data';
import { useCoach } from '../services/coach';
import { subscribeQueue, analyzeSoon, type QueueStatus } from '../services/analysisQueue';
import { games as G, attempts as AT, srs as SRS } from '../store/db';
import { download } from '../services/importer';
import { levelFor, explainMove } from '../coach/explain';
import { storyFor, type Step } from '../coach/teach';
import { commentFor, gameSummary } from '../coach/voice';
import { IdeaLab } from '../ui/IdeaLab';
import { AnalysisBoard } from '../ui/AnalysisBoard';
import { CLASS_LABEL, CLASS_MEANING, CLASS_ORDER, BADGE_GLYPH, badgeFor } from '../ui/classes';
import { WhyBetter } from '../ui/WhyBetter';
import { compareMoves, type Comparison } from '../coach/compare';
import { CoachSays } from '../ui/Coach';
import { Explained } from '../ui/Explained';
import { SpeakButton, speak } from '../ui/coachUi';
import { go } from '../services/router';
import { tryMove, uid, START_FEN } from '../chess/util';
import { coachEngine } from '../engine/browser';
import { scoreOf, winPct, EngineCancelled } from '../engine/uci';
import { gameRating } from '../analysis/ratingModel';
import { shadowAgreement } from '../analysis/insights';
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
      if (e.key === 'ArrowLeft') { e.preventDefault(); setView(null); setMode('moves'); setPly((p) => Math.max(-1, p - 1)); }
      if (e.key === 'Home') { e.preventDefault(); setView(null); setMode('moves'); setPly(-1); }
      if (e.key === 'End') { e.preventDefault(); setView(null); setMode('moves'); setPly(game.moves.length - 1); }
      if (e.key === 'f') setFlip((x) => !(x ?? game.userColor === 'b'));
      if (e.key === 'ArrowRight') { e.preventDefault(); setView(null); setMode('moves'); setPly((p) => Math.min(game.moves.length - 1, p + 1)); }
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
  const user = game.userColor, oppC = user === 'w' ? 'b' : 'w';
  const mistakes = a ? a.moves.filter((m) => m.color === user && SERIOUS.includes(m.cls)) : [];
  // Turning points: big swings for either side, your own great/brilliant moves, and their brilliancies.
  const keyMoments = a ? a.moves.filter((m) => m.winLoss >= 10 || m.cls === 'miss' || m.cls === 'brilliant' || (m.cls === 'great' && m.color === user)) : [];

  // What the board shows: a panel's own view, or the game at the selected move.
  const def: View = { fen: fens[ply + 1] ?? fens[0], last: ply >= 0 ? [game.moves[ply].slice(0, 2), game.moves[ply].slice(2, 4)] : undefined, evalCp: ma ? ma.evalAfter : a?.moves[0]?.evalBefore ?? null };
  if (ma) {
    def.badge = badgeFor(ma.uci.slice(2, 4), ma.cls);
    if (ERR.includes(ma.cls) || ma.cls === 'good') def.arrows = [{ from: ma.bestUci.slice(0, 2), to: ma.bestUci.slice(2, 4), color: 'green' }];
  }
  const v = view ?? def;
  const chart = a ? [{ ply: 0, v: clamp(a.moves[0]?.evalBefore ?? 0) }, ...a.moves.map((m) => ({ ply: m.ply + 1, v: clamp(m.evalAfter) }))] : [];
  const goPly = (p: number) => { setView(null); setMode('moves'); setPly(p); };

  return (
    <div className="mx-auto w-full max-w-[1320px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-2 sm:px-0">
        <div className="min-w-0">
          <a href="#/games" className="text-xs text-ink-400 hover:text-ink-200">← All games</a>
          <h1 className="h-display text-xl sm:text-2xl truncate">Game Review <span className="text-ink-400 text-base">vs {game.opponent.name}</span> <ResultBadge result={game.result} color={user} /></h1>
          <div className="text-xs text-ink-400">{fmtDate(game.date)}{game.timeClass ? ` · ${game.timeClass}` : ''} · {game.opening ? `${game.opening.eco} ${game.opening.name}` : 'Opening not identified'} · {game.termination || game.result}{game.url && <> · <a className="underline" href={game.url} target="_blank" rel="noreferrer">on Chess.com</a></>}</div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button className={`btn btn-sm ${mode === 'summary' ? 'btn-primary' : ''}`} onClick={() => { setMode('summary'); setView(null); }}>Summary</button>
          <button className={`btn btn-sm ${mode === 'moves' ? 'btn-primary' : ''}`} disabled={!a} onClick={() => { setMode('moves'); setView(null); if (ply < 0) setPly(0); }}>Moves</button>
          <button className={`btn btn-sm ${mode === 'learn' ? 'btn-primary' : ''}`} disabled={!mistakes.length} onClick={() => setMode('learn')}>Learn from mistakes{mistakes.length ? ` (${mistakes.length})` : ''}</button>
          <button className="btn btn-sm" onClick={() => setExplore({ fen: v.fen, gameMove: mode === 'moves' ? game.moves[ply + 1] : undefined })}>Analyse</button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px] items-start">
        <div>
          <div className="mx-auto flex w-full max-w-[min(100%,calc(100vh-180px))] gap-2">
            <EvalBar cp={v.evalCp ?? null} flipped={orientation === 'black'} />
            <div className="flex-1 min-w-0"><Board fen={v.fen} orientation={orientation} movable={v.movable ?? 'none'} onMove={v.onMove} lastMove={v.last} arrows={v.arrows} highlights={v.highlights} badge={v.badge} theme={data.settings.boardTheme} coords={data.settings.showCoords} /></div>
          </div>
          {a && (
            <div className="mt-3 card p-2 h-24 sm:h-28">
              <ResponsiveContainer>
                <AreaChart data={chart} onClick={(e) => { const p = (e as { activeLabel?: number })?.activeLabel; if (typeof p === 'number') goPly(p - 1); }}>
                  <defs><linearGradient id="evg" x1="0" y1="0" x2="0" y2="1"><stop offset="50%" stopColor="#ecebe6" stopOpacity={0.85} /><stop offset="50%" stopColor="#ecebe6" stopOpacity={0.05} /></linearGradient></defs>
                  <XAxis dataKey="ply" hide /><YAxis domain={[-6, 6]} hide />
                  <ReferenceLine y={0} stroke="#4a5060" />
                  {keyMoments.map((m) => <ReferenceLine key={m.ply} x={m.ply + 1} stroke={m.cls === 'brilliant' ? '#3cc8c8' : m.cls === 'great' ? '#6aa6e8' : m.color === user ? '#e05a4f' : '#6b7385'} strokeDasharray="2 3" />)}
                  {ply >= 0 && <ReferenceLine x={ply + 1} stroke="#d4b06a" />}
                  <Tooltip contentStyle={{ background: '#16181d', border: '1px solid #333845', borderRadius: 8, fontSize: 12 }} formatter={(x) => [(Number(x) > 0 ? '+' : '') + Number(x).toFixed(1), 'Eval']} labelFormatter={(l) => `Move ${Math.ceil(Number(l) / 2)}`} />
                  <Area type="monotone" dataKey="v" stroke="#d4b06a" strokeWidth={1.5} fill="url(#evg)" baseValue={0} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        <div className="space-y-3 min-w-0">
          {!a ? (
            <Card><div className="flex items-center gap-3 text-sm"><Spinner /> {q?.gameId === game.id ? `Stockfish is reviewing this game… ${q.done}/${q.total} positions` : 'Waiting for analysis…'}</div></Card>
          ) : mode === 'summary' ? (
            <Summary g={game} allGames={data.games} keyMoments={keyMoments} onStart={() => goPly(0)} onLearn={() => setMode('learn')} onPick={goPly} />
          ) : mode === 'learn' ? (
            <LearnMistakes g={game} list={mistakes} setView={setView} level={level} onExit={() => { setMode('summary'); setView(null); }} />
          ) : (
            <>
              {ma ? <MovePanel key={ma.ply} g={game} m={ma} maxLine={maxLine} level={level} setView={setView} voice={data.settings.voice}
                onNextKey={() => { const n = keyMoments.find((k) => k.ply > ply); if (n) goPly(n.ply); }}
                onExplore={(line) => setExplore({ fen: ma.fenBefore, gameMove: ma.uci, initialLine: line, title: `${moveName(ma)}: try it yourself` })}
                onLab={() => setLab({ fen: ma.fenBefore, intro: `Move ${Math.floor(ma.ply / 2) + 1}: in the game ${ma.color === user ? 'you' : 'your opponent'} played ${ma.san}. Try any move and I'll show you what happens.` })} />
                : <CoachSays text="Here's the starting position. Step through the game with ▶ or the arrow keys; I'll comment on every move." />}
              <Card className="!p-2">
                <div className="h-[180px]"><MoveList sans={game.sans} current={ply} classes={a.moves.map((m) => m.cls)} onSelect={goPly} /></div>
                <div className="mt-2 flex justify-between gap-1 border-t border-ink-700 pt-2">
                  <button className="btn btn-ghost btn-sm" onClick={() => goPly(-1)} aria-label="Start">⏮</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => goPly(Math.max(-1, ply - 1))} aria-label="Back">◀</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => goPly(Math.min(game.moves.length - 1, ply + 1))} aria-label="Forward">▶</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => goPly(game.moves.length - 1)} aria-label="End">⏭</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => { const n = a.moves.find((m) => m.ply > ply && m.color === user && SERIOUS.includes(m.cls)); if (n) goPly(n.ply); }} title="Next mistake of yours">Next ??</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setFlip(orientation === 'white')} aria-label="Flip">⇅</button>
                </div>
              </Card>
            </>
          )}
          <div className="flex flex-wrap gap-1.5 px-1">
            {a && mistakes[0] && <button className="btn btn-sm" onClick={() => go(`play/from/${encodeURIComponent(mistakes.slice().sort((x, y) => y.winLoss - x.winLoss)[0].fenBefore)}/${game.opponent.elo ?? ''}/${user}`)} title="Play the position again from your worst mistake, against a bot near your opponent's rating">⟲ Rewind & replay</button>}
            <button className="btn btn-sm" onClick={() => go(`coach/${encodeURIComponent(v.fen)}`)}>Ask the coach</button>
            <button className="btn btn-sm" onClick={() => download(`game-${game.id}.pgn`, game.pgn)}>PGN</button>
            <button className="btn btn-sm btn-ghost" onClick={() => setDel(true)}>Delete</button>
          </div>
        </div>
      </div>
      {lab && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-ink-950/95 backdrop-blur p-2 sm:p-6">
          <div className="mx-auto max-w-[1280px]"><IdeaLab fen={lab.fen} level={level} theme={data.settings.boardTheme} coords={data.settings.showCoords} onClose={() => setLab(null)} intro={lab.intro} /></div>
        </div>
      )}
      {explore && (
        <div data-explorer className="fixed inset-0 z-40 overflow-y-auto bg-ink-950/95 backdrop-blur p-2 sm:p-6">
          <div className="mx-auto max-w-[1320px]"><AnalysisBoard fen={explore.fen} gameMove={explore.gameMove} initialLine={explore.initialLine} orientation={orientation} theme={data.settings.boardTheme} coords={data.settings.showCoords}
            title={explore.title ?? 'Analyse from here'} onClose={() => setExplore(null)} /></div>
        </div>
      )}
      <Modal open={del} onClose={() => setDel(false)} title="Delete this game?">
        <p className="text-sm text-ink-300">The game and its analysis are removed from your history and all your ratings.</p>
        <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={() => setDel(false)}>Cancel</button><button className="btn btn-primary" onClick={async () => { await G.del(game.id); go('games'); }}>Delete</button></div>
      </Modal>
      {void oppC}
    </div>
  );
}

// ---------------------------------------------------------------- Summary
function phaseGrade(acc: number): MoveClass { return acc >= 92 ? 'best' : acc >= 84 ? 'excellent' : acc >= 74 ? 'good' : acc >= 62 ? 'inaccuracy' : 'mistake'; }
function Summary({ g, keyMoments, onStart, onLearn, onPick, allGames }: { g: GameRecord; keyMoments: MoveAnalysis[]; onStart: () => void; onLearn: () => void; onPick: (p: number) => void; allGames?: GameRecord[] }) {
  const a = g.analysis!;
  const u = g.userColor, o = u === 'w' ? 'b' : 'w';
  const n = (c: 'w' | 'b') => a.moves.filter((m) => m.color === c && m.cls !== 'forced').length;
  const count = (c: 'w' | 'b', k: MoveClass) => a.moves.filter((m) => m.color === c && m.cls === k).length;
  const gr = (c: 'w' | 'b') => gameRating(a.accuracy[c], n(c), c === u ? g.userElo : g.opponent.elo);
  const s = scoreFor(g);
  const worstPhase = (['opening', 'middlegame', 'endgame'] as const).filter((p) => a.phases[p].moves >= 4).sort((x, y) => a.phases[x].accuracy - a.phases[y].accuracy)[0];
  const sum = gameSummary({ won: s === 1 ? true : s === 0 ? false : null, acc: a.accuracy[u], oppAcc: a.accuracy[o], rating: gr(u), blunders: a.counts[u].blunder, misses: a.counts[u].miss,
    brilliant: count(u, 'brilliant'), great: count(u, 'great'), worstPhase: worstPhase && a.phases[worstPhase].accuracy < 80 ? worstPhase : undefined, opening: g.opening?.name });
  const sh = shadowAgreement(g);
  const mistakes = a.moves.filter((m) => m.color === u && SERIOUS.includes(m.cls)).length;
  const others = (allGames ?? []).filter((x) => x.analysis && x.id !== g.id).slice(-30);
  const avgAcc = others.length >= 3 ? others.reduce((t, x) => t + x.analysis!.accuracy[x.userColor], 0) / others.length : null;
  return (
    <>
      <CoachSays mood={sum.mood} text={sum.text} />
      <Card>
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1.5 text-sm items-center">
          <span />
          <span className="label text-center">You</span><span className="label text-center">{g.opponent.name.slice(0, 12)}</span>
          <span className="text-ink-300">Accuracy{avgAcc !== null && <span className="block text-[10px] text-ink-500">your average {avgAcc.toFixed(0)}%</span>}</span>
          <span className="text-center text-xl font-semibold tabular-nums">{a.accuracy[u].toFixed(1)}</span><span className="text-center text-xl font-semibold tabular-nums text-ink-300">{a.accuracy[o].toFixed(1)}</span>
          {g.siteAccuracy && <><span className="text-ink-400 text-xs">Chess.com accuracy</span><span className="text-center text-xs tabular-nums">{g.siteAccuracy[u]?.toFixed(1) ?? '—'}</span><span className="text-center text-xs tabular-nums text-ink-400">{g.siteAccuracy[o]?.toFixed(1) ?? '—'}</span></>}
          <span className="text-ink-300">Game rating</span>
          <span className="text-center font-semibold tabular-nums text-brass-300">{gr(u)}</span><span className="text-center font-semibold tabular-nums text-ink-300">{gr(o)}</span>
          {sh !== null && <><span className="text-ink-300">2500 Shadow</span><span className="text-center tabular-nums">{sh}%</span><span /></>}
        </div>
        <div className="mt-4 border-t border-ink-700 pt-3 space-y-1">
          {CLASS_ORDER.map((k) => {
            const cu = count(u, k), co = count(o, k);
            if (!cu && !co && !['best', 'mistake', 'blunder', 'inaccuracy'].includes(k)) return null;
            const first = a.moves.find((m) => m.color === u && m.cls === k);
            return (
              <button key={k} disabled={!first} onClick={() => first && onPick(first.ply)} className="w-full grid grid-cols-[1fr_auto_2.5rem_2.5rem] items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-ink-800 disabled:hover:bg-transparent" title={CLASS_MEANING[k]}>
                <span className={`text-left cls-${k} font-medium`}>{CLASS_LABEL[k]}</span>
                <span className={`h-5 w-5 rounded-full bg-cls-${k} text-[10px] font-extrabold text-white flex items-center justify-center`}>{BADGE_GLYPH[k]}</span>
                <span className="text-center tabular-nums font-semibold">{cu}</span><span className="text-center tabular-nums text-ink-400">{co}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 border-t border-ink-700 pt-3 grid grid-cols-3 gap-2 text-center">
          {(['opening', 'middlegame', 'endgame'] as const).map((p) => {
            const ph = a.phases[p];
            const cls = phaseGrade(ph.accuracy);
            return (
              <div key={p} className="rounded-lg bg-ink-900 p-2">
                <div className="label !text-[10px]">{p}</div>
                {ph.moves ? <div className="mt-1 flex items-center justify-center gap-1.5"><span className={`h-5 w-5 rounded-full bg-cls-${cls} text-[10px] font-extrabold text-white flex items-center justify-center`}>{BADGE_GLYPH[cls]}</span><span className="text-sm font-semibold tabular-nums">{ph.accuracy.toFixed(0)}%</span></div> : <div className="text-xs text-ink-500 mt-1">—</div>}
              </div>
            );
          })}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button className="btn btn-primary" onClick={onStart}>Start review</button>
          <button className="btn" disabled={!mistakes} onClick={onLearn}>Retry mistakes ({mistakes})</button>
        </div>
      </Card>
      {keyMoments.length > 0 && (
        <Card title="Key moments">
          <div className="space-y-1">
            {keyMoments.slice(0, 10).map((m) => (
              <button key={m.ply} onClick={() => onPick(m.ply)} className="w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-ink-800">
                <span className={`h-5 w-5 shrink-0 rounded-full bg-cls-${m.cls} text-[10px] font-extrabold text-white flex items-center justify-center`}>{BADGE_GLYPH[m.cls]}</span>
                <span className="font-mono text-sm w-24 shrink-0">{moveName(m)}</span>
                <span className="text-xs text-ink-300 truncate">{m.color === u ? 'You' : 'Opponent'} · {CLASS_LABEL[m.cls]}{ERR.includes(m.cls) ? ` · best ${m.bestSan}` : ''}</span>
              </button>
            ))}
          </div>
        </Card>
      )}
      {a.lessons.length > 0 && (
        <Card title="What this game teaches">
          <ul className="space-y-2 text-sm">{a.lessons.map((l) => <li key={l.key} className="text-ink-200"><Explained text={l.text} /></li>)}</ul>
        </Card>
      )}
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
function MovePanel({ g, m, maxLine, level, setView, voice, onNextKey, onExplore, onLab }: { g: GameRecord; m: MoveAnalysis; maxLine: number; level: ReturnType<typeof levelFor>; setView: (v: View | null) => void; voice: boolean; onNextKey: () => void; onExplore: (line?: string[]) => void; onLab: () => void }) {
  const c = useMemo(() => commentFor(m, g.userColor, maxLine), [m.ply, maxLine]);
  const [panel, setPanel] = useState<'none' | 'retry' | 'best' | 'follow' | 'deep'>('none');
  const [step, setStep] = useState(0);
  const mine = m.color === g.userColor;
  const bad = ERR.includes(m.cls);
  const cmp = useMemo(() => (bad || m.cls === 'good' ? storedComparison(m) : null), [m.ply]);
  useEffect(() => { if (voice) speak(`${c.headline} ${c.body}`); }, [m.ply]);
  useEffect(() => { setView(null); setPanel('none'); setStep(0); }, [m.ply]);
  // Follow-up / best line: step through it on the board.
  const line = panel === 'best' ? m.bestLineUci.slice(0, maxLine) : panel === 'follow' ? m.replyLineUci.slice(0, maxLine) : [];
  const base = panel === 'best' ? m.fenBefore : m.fenAfter;
  const story = useMemo(() => (line.length ? storyFor(base, line, g.userColor, level) : null), [panel, m.ply]);
  useEffect(() => {
    if (panel !== 'best' && panel !== 'follow') return;
    const c2 = new Chess(base);
    let last: [string, string] | undefined;
    for (const u of line.slice(0, step)) { tryMove(c2, u); last = [u.slice(0, 2), u.slice(2, 4)]; }
    const nx = line[step];
    setView({ fen: c2.fen(), last, arrows: nx ? [{ from: nx.slice(0, 2), to: nx.slice(2, 4), color: panel === 'best' ? 'green' : 'red' }] : [], evalCp: null });
  }, [panel, step, m.ply]);
  return (
    <>
      <div className="flex items-start gap-1">
        <CoachSays className="flex-1" mood={c.mood}>
          <div className="flex items-center gap-2">
            <span className={`h-5 w-5 shrink-0 rounded-full bg-cls-${m.cls} text-[10px] font-extrabold text-white flex items-center justify-center`}>{BADGE_GLYPH[m.cls]}</span>
            <b className={`cls-${m.cls}`}>{c.headline}</b>
          </div>
          <p className="mt-1.5 text-ink-200"><Explained text={c.body} /></p>
          {!mine && SERIOUS.includes(m.cls) && <p className="mt-1.5 text-xs text-good">Your opponent erred here. Could you punish it? See the next move.</p>}
        </CoachSays>
        <SpeakButton text={`${c.headline} ${c.body}`} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {mine && bad && <button className={`btn btn-sm ${panel === 'retry' ? 'btn-primary' : ''}`} onClick={() => setPanel(panel === 'retry' ? 'none' : 'retry')}>↻ Retry</button>}
        {m.bestUci !== m.uci && <button className={`btn btn-sm ${panel === 'best' ? 'btn-primary' : ''}`} onClick={() => { setPanel(panel === 'best' ? 'none' : 'best'); setStep(0); if (panel === 'best') setView(null); }}>★ Best: {m.bestSan}</button>}
        {m.replyLineUci.length > 0 && <button className={`btn btn-sm ${panel === 'follow' ? 'btn-primary' : ''}`} onClick={() => { setPanel(panel === 'follow' ? 'none' : 'follow'); setStep(0); if (panel === 'follow') setView(null); }}>Show follow-up</button>}
        {mine && SERIOUS.includes(m.cls) && <button className={`btn btn-sm ${panel === 'deep' ? 'btn-primary' : ''}`} onClick={() => { setPanel(panel === 'deep' ? 'none' : 'deep'); setView(null); }}>Deep dive</button>}
        <button className="btn btn-sm btn-ghost" onClick={onNextKey}>Next key moment ›</button>
      </div>
      {panel === 'retry' && <Retry m={m} setView={setView} onClose={() => { setPanel('none'); setView(null); }} />}
      {(panel === 'best' || panel === 'follow') && story && (
        <Card>
          <div className="label mb-1">{panel === 'best' ? `Best line: ${m.bestSan}` : `What happens after ${m.san}`}</div>
          <StoryList steps={story.steps} at={step} onPick={setStep} tone={panel === 'best' ? 'good' : 'bad'} />
          <p className="mt-2 text-sm">In the end <b className={panel === 'best' ? 'text-good' : 'text-blunder'}>{story.result}</b>.</p>
          <div className="mt-2 flex gap-1.5">
            <button className="btn btn-sm" disabled={step <= 0} onClick={() => setStep(step - 1)}>◀</button>
            <button className="btn btn-sm btn-primary" disabled={step >= line.length} onClick={() => setStep(step + 1)}>Next move ▶</button>
            <button className="btn btn-sm btn-ghost" onClick={() => onExplore(line)}>Explore on the board</button>
          </div>
        </Card>
      )}
      {panel === 'deep' && <DeepDive g={g} m={m} level={level} maxLine={maxLine} setView={setView} onLab={onLab} onExplore={() => onExplore()} />}
      {cmp && panel === 'none' && !cmp.equal && <WhyBetter c={cmp} />}
      {panel === 'none' && m.timeMs !== undefined && mine && <p className="px-1 text-[11px] text-ink-500">You spent {(m.timeMs / 1000).toFixed(0)}s on this move{g.clocks?.[m.ply] !== undefined ? `, ${Math.floor(g.clocks[m.ply] / 60000)}:${String(Math.floor((g.clocks[m.ply] % 60000) / 1000)).padStart(2, '0')} left` : ''}.</p>}
    </>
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
    <Card className="border-brass-600/50">
      <div className="mb-3 grid grid-cols-4 gap-1">{STEPS.map((s, i) => <button key={s} onClick={() => { setStep(i); setLineStep(1); }} className={`rounded-md px-1 py-1 text-[11px] font-semibold ${i === step ? 'bg-brass-500/25 text-brass-300' : 'bg-ink-800 text-ink-400 hover:text-ink-200'}`}>{s}</button>)}</div>
      <div className="text-sm leading-relaxed text-ink-200 min-h-[100px]">
        {step === 0 && <><p>It's your move as {m.color === 'w' ? 'White' : 'Black'}.{m.threatUci ? <> Your opponent is threatening <b>{m.threatSan}</b> (yellow arrow).</> : null}</p><p className="mt-2 text-ink-300">Before looking: what are all the checks, captures and threats, for you and for them?</p></>}
        {step === 1 && <><p className="font-semibold text-ink-100"><Explained text={m.tags[0]?.why ?? ex.problemShort} /></p><StoryList steps={mineStory.steps} at={lineStep} onPick={setLineStep} tone="bad" /><p className="mt-2">In the end <b className="text-blunder">{mineStory.result}</b>.</p></>}
        {step === 2 && <><p className="font-semibold text-ink-100"><Explained text={`The better move was ${m.bestSan}.${ex.bestIdea ? ` ${ex.bestIdea}` : ''}`} /></p><StoryList steps={bestStory.steps} at={lineStep} onPick={setLineStep} tone="good" /><p className="mt-2">That way <b className="text-good">{bestStory.result}</b>.</p></>}
        {step === 3 && <><p className="font-semibold text-ink-100"><Explained text={ex.concept} /></p><p className="mt-2 text-ink-300">How to spot it next time: <Explained text={ex.recognize} /></p></>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {step < 3 ? <button className="btn btn-primary btn-sm" onClick={() => { setStep(step + 1); setLineStep(1); }}>Next →</button> : <button className="btn btn-primary btn-sm" onClick={onLab}>Try your own ideas</button>}
        {(step === 1 || step === 2) && <button className="btn btn-sm" onClick={onLab}>What if I play something else?</button>}
        <button className="btn btn-sm btn-ghost" onClick={onExplore}>Analysis board</button>
      </div>
      {void g}
    </Card>
  );
}

// ---------------------------------------------------------------- Retry
/** Play the position again: is your new move as good as the best move? */
function Retry({ m, setView, onClose, onResult }: { m: MoveAnalysis; setView: (v: View | null) => void; onClose?: () => void; onResult?: (ok: boolean, uci: string) => void }) {
  const [state, setState] = useState<'try' | 'checking' | 'right' | 'wrong' | 'shown'>('try');
  const [msg, setMsg] = useState('');
  const [hint, setHint] = useState(0);
  const tries = useRef(0);
  const color = m.color === 'w' ? 'white' : 'black';
  const hints = useMemo(() => buildHints(m.fenBefore, m.bestUci), [m.ply]);
  const show = (extra: Partial<View> = {}) => setView({ fen: m.fenBefore, movable: color, onMove: check, evalCp: m.evalBefore, ...extra });
  useEffect(() => { show(); return () => setView(null); }, [m.ply]);
  async function check(uci: string) {
    tries.current++;
    const after = new Chess(m.fenBefore);
    const mv = tryMove(after, uci);
    if (!mv) return;
    setView({ fen: after.fen(), last: [uci.slice(0, 2), uci.slice(2, 4)], evalCp: null });
    let ok = uci === m.bestUci || (uci === m.secondUci && m.bestCp !== undefined && m.secondCp !== undefined && winPct(m.bestCp) - winPct(m.secondCp) < 5);
    let note = '';
    if (!ok && uci === m.uci) note = 'That\'s the move you played in the game.';
    else if (!ok) {
      setState('checking');
      try {
        const r = await coachEngine.analyze(after.fen(), { depth: 12 });
        const mine = -scoreOf(r.lines[0]);
        ok = winPct(m.bestCp ?? 0) - winPct(mine) < 5;
      } catch (e) { if (e instanceof EngineCancelled) return; }
    }
    if (after.isCheckmate()) ok = true;
    playSound(ok ? 'good' : 'bad');
    setState(ok ? 'right' : 'wrong');
    setMsg(ok ? `${mv.san}: correct! ${uci === m.bestUci ? 'That\'s the best move.' : `Just as good as ${m.bestSan}.`}` : `${mv.san} isn't it. ${note} Try again.`);
    onResult?.(ok && tries.current === 1 && hint === 0, uci);
    if (!ok) setTimeout(() => { setState('try'); show(); }, 900);
  }
  return (
    <Card className="border-brass-600/50">
      <p className="text-sm text-ink-100 font-semibold">Find a better move for {m.color === 'w' ? 'White' : 'Black'}.</p>
      {state === 'checking' && <p className="mt-1 text-sm text-ink-300 flex items-center gap-2"><Spinner /> Checking…</p>}
      {msg && state !== 'checking' && <p className={`mt-1 text-sm ${state === 'right' ? 'text-good' : 'text-mistake'}`}><Explained text={msg} /></p>}
      {hint > 0 && state !== 'right' && <p className="mt-1 text-sm text-ink-300">💡 <Explained text={hints[Math.min(hint, hints.length) - 1]?.text ?? ''} /></p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {state !== 'right' && state !== 'shown' && hint < hints.length && <button className="btn btn-sm" onClick={() => { const h = hints[hint]; setHint(hint + 1); show({ highlights: h?.highlights, arrows: h?.arrow ? [{ from: h.arrow.from, to: h.arrow.to, color: 'blue' }] : [] }); }}>Hint</button>}
        {state !== 'right' && <button className="btn btn-sm" onClick={() => { setState('shown'); setMsg(`The move was ${m.bestSan}.`); setView({ fen: m.fenBefore, arrows: [{ from: m.bestUci.slice(0, 2), to: m.bestUci.slice(2, 4), color: 'green' }], evalCp: m.evalBefore }); onResult?.(false, ''); }}>Show solution</button>}
        {onClose && <button className="btn btn-sm btn-ghost" onClick={onClose}>Close</button>}
      </div>
    </Card>
  );
}

/** Learn from mistakes: every serious mistake of yours, one after another. */
function LearnMistakes({ g, list, setView, level, onExit }: { g: GameRecord; list: MoveAnalysis[]; setView: (v: View | null) => void; level: ReturnType<typeof levelFor>; onExit: () => void }) {
  const [i, setI] = useState(0);
  const [results, setResults] = useState<Record<number, boolean>>({});
  const t0 = useRef(Date.now());
  const m = list[i];
  useEffect(() => { t0.current = Date.now(); }, [i]);
  if (!m) {
    const ok = Object.values(results).filter(Boolean).length;
    return (
      <Card className="text-center">
        <CoachSays mood={ok === list.length ? 'cool' : 'happy'} text={`Done! You found ${ok} of ${list.length} on the first try. Missed positions come back in your reviews; similar ones appear in your training.`} />
        <div className="mt-4 flex flex-wrap justify-center gap-2"><button className="btn" onClick={() => { setI(0); setResults({}); }}>Again</button>
          {list.find((x) => x.tags[0]) && <button className="btn" onClick={() => go(`training/session/weakness/${list.find((x) => x.tags[0])!.tags[0].key}`)}>Practise similar positions</button>}
          <button className="btn btn-primary" onClick={onExit}>Back to summary</button></div>
      </Card>
    );
  }
  async function record(ok: boolean) {
    if (results[m.ply] !== undefined) return;
    setResults((r) => ({ ...r, [m.ply]: ok }));
    const exId = `game-${g.id}-${m.ply}`;
    const card = await SRS.get(exId);
    await SRS.put(nextCard(card, exId, ok, Date.now() - t0.current));
    await AT.add({ id: uid(), exerciseId: exId, date: Date.now(), success: ok, timeMs: Date.now() - t0.current, theme: 'own', kind: 'own_mistake', rating: 1300, hints: 0, mode: 'review' });
  }
  const ex = explainMove(m, level);
  return (
    <>
      <div className="flex items-center justify-between px-1">
        <span className="label">Mistake {i + 1} of {list.length}</span>
        <div className="flex gap-1">{list.map((x, j) => <span key={x.ply} className={`h-2.5 w-2.5 rounded-full ${results[x.ply] === true ? 'bg-good' : results[x.ply] === false ? 'bg-blunder' : j === i ? 'bg-brass-400' : 'bg-ink-600'}`} />)}</div>
      </div>
      <CoachSays mood="thinking" text={`Move ${Math.floor(m.ply / 2) + 1}: you played ${m.san} here, ${m.cls === 'blunder' ? 'a blunder' : m.cls === 'miss' ? 'and missed a win' : 'a mistake'}. ${m.threatUci ? 'Careful: your opponent has a threat. ' : ''}Can you find something better?`} />
      <Retry key={m.ply} m={m} setView={setView} onResult={(ok) => void record(ok)} />
      {results[m.ply] !== undefined && <Card><p className="text-sm text-ink-200"><Explained text={ex.concept} /></p></Card>}
      <div className="flex gap-2">
        <button className="btn btn-primary flex-1" onClick={() => { setView(null); setI(i + 1); }}>{i + 1 < list.length ? 'Next mistake →' : 'Finish'}</button>
        <button className="btn btn-ghost" onClick={onExit}>Exit</button>
      </div>
    </>
  );
}
