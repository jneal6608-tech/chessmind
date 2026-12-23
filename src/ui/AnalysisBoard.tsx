// Free analysis: play any moves for both sides from a position, with a live
// evaluation bar, Stockfish's top lines, a label for every move you try
// (brilliant ... blunder) and plain-words answers to "why is this move better
// than that one?". Used from game reviews ("Analyse from here") and on its own.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import { Board, type Arrow } from './Board';
import { EvalBar } from './EvalBar';
import { MoveList } from './MoveList';
import { More, BoardLayout, Panel, Spinner } from './common';
import { Stepper } from './Stepper';
import { Explained } from './Explained';
import { CLASS_LABEL, CLASS_MEANING, badgeFor } from './classes';
import { coachEngine } from '../engine/browser';
import { scoreOf, winPct, formatScore, EngineCancelled, type EvalLine } from '../engine/uci';
import { tryMove, pvToSan, formatLine, sanOf } from '../chess/util';
import { describeMove } from '../coach/teach';
import { ideaShort } from '../coach/brief';
import { whyBetter } from '../coach/better';
import { Says, type Said } from './Says';
import { compareMoves, analyzeCandidates, alternativeCaptures, type Candidate, type Comparison } from '../coach/compare';
import { classOf } from '../analysis/review';
import { moveGain } from '../chess/tactics';
import type { MoveClass } from '../analysis/types';

interface Cached { lines: EvalLine[]; depth: number }
const DEPTH = 18;
const MIN_DEPTH = 10; // depth needed before a move is labelled

export interface AnalysisBoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  theme?: string;
  coords?: boolean;
  title?: string;
  intro?: string;
  /** The move actually played in the game from `fen`, if any (UCI). */
  gameMove?: string;
  /** Moves to load straight away (e.g. the engine's suggestion or the game continuation). */
  initialLine?: string[];
  onClose?: () => void;
  /** Extra tab for loading a position or a game. */
  setup?: ReactNode;
}

export function AnalysisBoard(p: AnalysisBoardProps) {
  const [line, setLine] = useState<string[]>(p.initialLine ?? []);
  const [idx, setIdx] = useState(0);
  const [flip, setFlip] = useState(p.orientation === 'black');
  const [showEngine, setShowEngine] = useState(true);
  const [cache, setCache] = useState<Record<string, Cached>>({});
  const [cmp, setCmp] = useState<{ fen: string; title: string; c: Comparison } | null>(null);
  const [cmpBusy, setCmpBusy] = useState(false);
  const [nonce, setNonce] = useState(0);
  const cacheRef = useRef(cache);
  cacheRef.current = cache;
  useEffect(() => { setLine(p.initialLine ?? []); setIdx(0); setCmp(null); }, [p.fen]);

  // Positions along the variation
  const fens = useMemo(() => {
    const c = new Chess(p.fen);
    const out = [c.fen()];
    for (const u of line) { if (!tryMove(c, u)) break; out.push(c.fen()); }
    return out;
  }, [p.fen, line.join(' ')]);
  const sans = useMemo(() => pvToSan(p.fen, line, 400), [p.fen, line.join(' ')]);
  const cur = Math.min(idx, fens.length - 1);
  const fen = fens[cur];
  const pos = new Chess(fen);
  const turn = pos.turn();
  const here = cache[fen];
  const lines = here?.lines ?? [];

  // Live engine on the current position (keeps the deepest result per position).
  useEffect(() => {
    if (pos.isGameOver()) {
      setCache((m) => ({ ...m, [fen]: { lines: [{ cp: pos.isCheckmate() ? undefined : 0, mate: pos.isCheckmate() ? 0 : undefined, pv: [], depth: 99 }], depth: 99 } }));
      return;
    }
    if ((cacheRef.current[fen]?.depth ?? 0) >= DEPTH) return;
    let cancelled = false;
    coachEngine.stop();
    const put = (ls: EvalLine[]) => {
      if (cancelled || !ls.length) return;
      const d = ls[0].depth;
      setCache((m) => (m[fen] && m[fen].depth > d ? m : { ...m, [fen]: { lines: [...ls], depth: d } }));
    };
    const t = setTimeout(() => {
      coachEngine.analyze(fen, { depth: DEPTH, multipv: 3, onInfo: put }).then((r) => put(r.lines)).catch(() => undefined);
    }, 120);
    return () => { cancelled = true; clearTimeout(t); coachEngine.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, nonce]);
  useEffect(() => () => coachEngine.stop(), []);

  function play(ucis: string[]) {
    const next = [...line.slice(0, cur), ...ucis];
    // Same moves as already in the line: just step forward.
    if (line.slice(0, next.length).join(' ') === next.join(' ')) { setIdx(next.length); return; }
    setLine(next); setIdx(next.length); setCmp(null);
  }

  // Label of every move in the variation, once both positions are analysed.
  const classes: (MoveClass | undefined)[] = line.slice(0, fens.length - 1).map((u, i) => labelMove(fens[i], fens[i + 1], u, cache));
  const lastMove = cur > 0 ? line[cur - 1] : undefined;
  const lastCls = cur > 0 ? classes[cur - 1] : undefined;
  const prev = cur > 0 ? cache[fens[cur - 1]] : undefined;

  // Why the best move was better than the one just played (instant: uses cached lines).
  const playedCmp = useMemo(() => {
    if (!lastMove || !prev || !here || prev.depth < MIN_DEPTH || here.depth < MIN_DEPTH) return null;
    const best = prev.lines[0];
    if (!best?.pv[0] || best.pv[0] === lastMove) return null;
    const pf = fens[cur - 1];
    const bestC: Candidate = { uci: best.pv[0], san: sanOf(pf, best.pv[0]), cp: scoreOf(best), pv: best.pv };
    const mine: Candidate = { uci: lastMove, san: sanOf(pf, lastMove), cp: -scoreOf(here.lines[0]), pv: [lastMove, ...(here.lines[0]?.pv ?? [])] };
    return compareMoves(pf, bestC, mine);
  }, [lastMove, prev?.depth, here?.depth, fen]);

  async function compareCandidates(ucis: string[], title: string) {
    setCmpBusy(true); setCmp(null);
    coachEngine.stop();
    try {
      const cands = await analyzeCandidates(coachEngine, fen, ucis, 14);
      if (cands.length >= 2) {
        cands.sort((a, b) => b.cp - a.cp);
        setCmp({ fen, title, c: compareMoves(fen, cands[0], cands[cands.length - 1]) });
      }
    } catch (e) { if (!(e instanceof EngineCancelled)) throw e; }
    finally { setCmpBusy(false); setNonce((n) => n + 1); }
  }
  function compareLines(i: number) {
    const a = lines[0], b = lines[i];
    if (!a || !b) return;
    const ca: Candidate = { uci: a.pv[0], san: sanOf(fen, a.pv[0]), cp: scoreOf(a), pv: a.pv };
    const cb: Candidate = { uci: b.pv[0], san: sanOf(fen, b.pv[0]), cp: scoreOf(b), pv: b.pv };
    setCmp({ fen, title: `${ca.san} or ${cb.san}?`, c: compareMoves(fen, ca, cb) });
  }

  const alts = useMemo(() => alternativeCaptures(fen).slice(0, 2), [fen]);
  const evalWhite = lines[0] ? (turn === 'w' ? scoreOf(lines[0]) : -scoreOf(lines[0])) : null;
  const arrows: Arrow[] = [];
  if (showEngine) {
    if (lines[0]?.pv[0]) arrows.push({ from: lines[0].pv[0].slice(0, 2), to: lines[0].pv[0].slice(2, 4), color: 'green' });
    if (lines[1]?.pv[0] && lines[1].pv[0] !== lines[0]?.pv[0] && winPct(scoreOf(lines[0])) - winPct(scoreOf(lines[1])) < 8) arrows.push({ from: lines[1].pv[0].slice(0, 2), to: lines[1].pv[0].slice(2, 4), color: 'blue' });
  }
  const gameSan = p.gameMove ? sanOf(p.fen, p.gameMove) : undefined;
  const thinking = !pos.isGameOver() && (here?.depth ?? 0) < DEPTH;

  const [tab, setTab] = useState('analysis');
  // The coach: the last move you tried, or the best move here.
  const top = lines[0]?.pv[0];
  const coachSaid = useMemo((): Said => {
    if (lastMove && cur > 0) {
      const san = sans[cur - 1], f = fens[cur - 1];
      if (!lastCls) return { headline: `${san}.`, body: ideaShort(f, lastMove, true), mood: 'thinking', tone: 'good' };
      const an = lastCls === 'inaccuracy' ? 'an ' : ['blunder', 'mistake', 'miss', 'book'].includes(lastCls) ? 'a ' : '';
      return { headline: `${san} is ${an}${lastCls}${lastCls === 'book' ? ' move' : ''}.`, body: playedCmp && !playedCmp.equal ? whyBetter(f, playedCmp.better, playedCmp.worse).full : ideaShort(f, lastMove, true), mood: ['blunder', 'mistake', 'miss'].includes(lastCls) ? 'concerned' : 'neutral', tone: lastCls, k: lastCls };
    }
    return showEngine && top && !p.intro ? { headline: `${sanOf(fen, top)} is the best move here.`, body: ideaShort(fen, top, true), mood: 'neutral', tone: 'good' } : { headline: '', body: p.intro ?? 'Move the pieces for both sides to test your ideas.', mood: 'neutral', tone: 'good' };
  }, [fen, lastMove, lastCls, playedCmp, top, showEngine, p.intro]);
  return (
    <BoardLayout
      coach={tab === 'setup' ? undefined : <Says c={coachSaid} />}
      board={<div className="flex w-full gap-1.5 wide:gap-2">
        {showEngine && <EvalBar cp={evalWhite} flipped={flip} thinking={thinking} />}
        <div className="min-w-0 flex-1"><Board fen={fen} orientation={flip ? 'black' : 'white'} movable="both" onMove={(u) => play([u])}
          lastMove={lastMove ? [lastMove.slice(0, 2), lastMove.slice(2, 4)] : undefined} arrows={arrows} theme={p.theme} coords={p.coords}
          badge={lastMove && lastCls ? badgeFor(lastMove.slice(2, 4), lastCls) : undefined} /></div>
      </div>}
      panel={
        <Panel title={p.title ?? 'Analysis'} icon="analysis" back={p.onClose}
          right={<span className="flex items-center gap-2 text-xs font-normal text-ink-300">{showEngine && !pos.isGameOver() && <>{thinking && <Spinner />}depth {Math.min(here?.depth ?? 0, DEPTH)}</>}<button className="btn btn-sm" aria-pressed={showEngine} onClick={() => setShowEngine(!showEngine)}>{showEngine ? 'Hide engine' : 'Show engine'}</button></span>}
          tabs={p.setup ? [{ id: 'analysis', label: 'Analysis', icon: 'analysis' }, { id: 'setup', label: 'Load a game', icon: 'review' }] : undefined} tab={tab} onTab={setTab}
          footer={<div className="space-y-2">
            <Stepper at={cur} max={fens.length - 1} onGo={setIdx} />
            <div className="flex gap-1.5"><button className="btn btn-sm flex-1" onClick={() => setFlip(!flip)}>Flip board</button><button className="btn btn-sm flex-1" onClick={() => { setLine([]); setIdx(0); setCmp(null); }} disabled={!line.length}>Start over</button></div>
          </div>}>
          {tab === 'setup' ? p.setup : <div className="space-y-3">
        {/* The move just played in the variation */}
        {lastMove && lastCls && (
          <div>
            {playedCmp && !playedCmp.equal && <div className="flex gap-2"><button className="btn btn-sm flex-1" onClick={() => setIdx(cur - 1)}>Take it back</button><button className="btn btn-sm flex-1" onClick={() => { const pv = prev!.lines[0].pv; setLine([...line.slice(0, cur - 1), ...pv.slice(0, 1)]); setIdx(cur); }}>Play {playedCmp.better.san}</button></div>}
            <More key={fen} className="mt-1">
              <div className="space-y-1 rounded-lg bg-ink-900 p-3 text-sm">
                <p className="text-xs text-ink-300">{CLASS_LABEL[lastCls]}. {CLASS_MEANING[lastCls]}</p>
                <p><Explained text={describeMove(fens[cur - 1], lastMove, new Chess(fens[cur - 1]).turn())} /></p>
                {playedCmp && !playedCmp.equal && <><p className="font-semibold"><Explained text={playedCmp.summary} /></p><ul className="list-disc space-y-0.5 pl-5 text-ink-300">{playedCmp.reasons.map((r, k) => <li key={k}><Explained text={r} /></li>)}</ul></>}
              </div>
            </More>
          </div>
        )}

        {/* Engine lines */}
        {showEngine && (
          <div>
            {pos.isGameOver() ? <p className="mt-1 text-sm text-ink-300">{pos.isCheckmate() ? 'Checkmate.' : 'The game is over (draw).'}</p> : (
              <div className="mt-1 space-y-1.5">
                {lines.slice(0, 3).map((l, i) => {
                  const ls = pvToSan(fen, l.pv, 10);
                  const ev = formatScore(turn === 'w' ? scoreOf(l) : -scoreOf(l));
                  return (
                    <div key={i} className="rounded-lg bg-ink-900 px-2 py-1.5">
                      <div className="flex items-start gap-2">
                        <span className={`w-12 shrink-0 text-center rounded px-1 text-xs font-bold tabular-nums ${scoreOf(l) * (turn === 'w' ? 1 : -1) >= 0 ? 'bg-white text-[#262421]' : 'bg-ink-700 text-ink-100'}`}>{ev}</span>
                        <div className="min-w-0 flex-1 flex flex-wrap gap-x-1 text-sm font-bold leading-relaxed">
                          {lineTokens(fen, ls).map((t, j) => t.move ? (
                            <button key={j} className={`hover:text-brass-300 hover:underline ${t.ply === 0 ? 'font-bold text-ink-100' : 'text-ink-200'}`} title="Play the line up to this move" onClick={() => play(l.pv.slice(0, t.ply + 1))}>{t.text}</button>
                          ) : <span key={j} className="text-ink-400">{t.text}</span>)}
                        </div>
                      </div>
                      {i > 0 && lines[0] && <button className="mt-1 text-xs font-bold text-brass-300 hover:underline" onClick={() => compareLines(i)}>Why is {sanOf(fen, lines[0].pv[0])} {winPct(scoreOf(lines[0])) - winPct(scoreOf(l)) < 3 ? 'about as good as' : 'better than'} {ls[0]}?</button>}
                    </div>
                  );
                })}
                {!lines.length && <div className="text-sm text-ink-400 flex items-center gap-2"><Spinner /> Thinking</div>}
              </div>
            )}
          </div>
        )}


        {gameSan && cur === 0 && <p className="text-sm text-ink-300">In the game, <b className="text-ink-100">{gameSan}</b> was played here.</p>}
        {line.length > 0 && <div className="max-h-44 overflow-y-auto rounded-lg bg-ink-900 p-1 scroll-thin"><MoveList sans={sans} current={cur - 1} classes={classes} startPly={plyOf(p.fen)} onSelect={(i) => setIdx(i + 1)} /></div>}

        {/* Several ways to capture the same piece */}
        {alts.map((a) => (
          <div key={a.square} className="rounded-lg bg-ink-900 p-3 text-sm">
            <div className="text-ink-200">You can take on <b>{a.square}</b> {a.sans.length === 2 ? 'two' : a.sans.length} ways: <span className="font-bold">{a.sans.join(', ')}</span>.</div>
            <button className="btn btn-sm mt-1.5" disabled={cmpBusy} onClick={() => compareCandidates(a.ucis, `Taking on ${a.square}: ${a.sans.join(' or ')}?`)}>Which capture is better, and why?</button>
          </div>
        ))}

        {cmpBusy && <div className="flex items-center gap-2 text-sm text-ink-400"><Spinner /> Comparing the moves</div>}
        {cmp && cmp.fen === fen && (
          <div className="rounded-lg bg-ink-900 p-3 text-sm">
            <div className="label">{cmp.title}</div>
            <p className="mt-1 font-semibold text-ink-100"><Explained text={cmp.c.equal ? 'Both moves are fine here. Pick the plan you like.' : whyBetter(cmp.fen, cmp.c.better, cmp.c.worse).full} /></p>
            <More className="mt-1" label="All the reasons"><p><Explained text={cmp.c.summary} /></p><ul className="list-disc space-y-0.5 pl-5 text-ink-300">{cmp.c.reasons.map((r, i) => <li key={i}><Explained text={r} /></li>)}</ul></More>
            <div className="mt-2 grid grid-cols-1 gap-1 text-xs text-ink-300">
              <div><b className="text-good">{cmp.c.better.san}</b>: <span className="font-bold">{formatLine(fen, pvToSan(fen, cmp.c.better.pv, 6))}</span></div>
              <div><b className="text-mistake">{cmp.c.worse.san}</b>: <span className="font-bold">{formatLine(fen, pvToSan(fen, cmp.c.worse.pv, 6))}</span></div>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn btn-sm" onClick={() => play(cmp.c.better.pv.slice(0, 1))}>Play {cmp.c.better.san}</button>
              <button className="btn btn-sm" onClick={() => play(cmp.c.worse.pv.slice(0, 1))}>Play {cmp.c.worse.san}</button>
            </div>
          </div>
        )}

          </div>}
        </Panel>
      } />
  );
}

/** Label for one move from two analysed positions, same rules as the game review. */
export function labelMove(before: string, afterFen: string, uci: string, cache: Record<string, Cached>): MoveClass | undefined {
  const a = cache[before], b = cache[afterFen];
  if (!a || !b || a.depth < MIN_DEPTH || b.depth < MIN_DEPTH || !a.lines[0]) return undefined;
  const legal = new Chess(before).moves().length;
  const best = a.lines[0], second = a.lines[1];
  const bestCp = scoreOf(best);
  const afterCp = -scoreOf(b.lines[0]);
  const bestPlayed = best.pv[0] === uci;
  const wBefore = winPct(bestCp), wAfter = winPct(afterCp);
  const winLoss = bestPlayed ? 0 : Math.max(0, wBefore - wAfter);
  const nearBest = !!second && second.pv[0] === uci && winPct(bestCp) - winPct(scoreOf(second)) < 2;
  const gap = second ? winPct(bestCp) - winPct(scoreOf(second)) : 0;
  const onlyMove = bestPlayed && !!second && gap >= 15 && wBefore > 15 && wBefore < 90 && legal > 1;
  const sacGain = (bestPlayed || winLoss < 2) && wAfter >= 45 && wBefore < 97 && legal > 1 ? moveGain(before, uci) : 0;
  const alt = bestPlayed ? second?.pv[0] : best.pv[0];
  const sacrifice = sacGain <= -2 && (!alt || moveGain(before, alt) > sacGain + 1);
  return classOf(winLoss, { book: false, forced: legal === 1, bestPlayed, missed: false, nearBest, onlyMove, sacrifice });
}

function plyOf(fen: string) {
  const p = fen.split(' ');
  return (Number(p[5]) - 1) * 2 + (p[1] === 'b' ? 1 : 0);
}
/** Split a SAN line into numbered, clickable tokens. */
function lineTokens(fen: string, sans: string[]) {
  const p = fen.split(' ');
  let no = Number(p[5]) || 1;
  let white = p[1] === 'w';
  const out: { text: string; move: boolean; ply: number }[] = [];
  sans.forEach((s, i) => {
    if (white) out.push({ text: `${no}.`, move: false, ply: -1 });
    else if (i === 0) out.push({ text: `${no}...`, move: false, ply: -1 });
    out.push({ text: s, move: true, ply: i });
    if (!white) no++;
    white = !white;
  });
  return out;
}
