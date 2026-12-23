import { Explained } from './Explained';
// Solves one exercise. Tactics: find the move(s); a sound move that is not the
// best gets another try, and one that is just as good is accepted. Endgames: play the position out against
// Stockfish until the goal is reached or missed.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import { Board, type Arrow } from './Board';
import { BoardLayout, Panel, More } from './common';
import { Icon, type IconName } from './Icon';
import type { Exercise } from '../training/types';
import { coachEngine, playEngine } from '../engine/browser';
import { scoreOf, winPct, EngineCancelled } from '../engine/uci';
import { judgeTry, tryWords } from '../coach/better';
import { answerWords, ideaShort } from '../coach/brief';
import { Says, SideMark, sideName, type Said } from './Says';
import { WhyNot } from './WhyNot';
import { badgeFor } from './classes';
import type { MoveClass } from '../analysis/types';
import { tryMove, sanOf, material } from '../chess/util';
import { THEME_LABEL } from '../training/themes';
import { recordAttempt } from '../training/record';
import { playSound } from '../services/sound';
import { storyFor, explainThreat, type ThreatInfo } from '../coach/teach';
import type { Mood } from './Coach';
import { THEME_GUIDE, guideFor } from '../data/themeGuides';
import { buildHints } from '../coach/hints';
import { describeMove } from '../coach/teach';
import { useAppData } from '../services/data';
import { levelFor } from '../coach/explain';

export interface SolveResult { success: boolean; timeMs: number; hints: number }

export interface SolverProps {
  ex: Exercise; mode: string; theme?: string; onDone?: (r: SolveResult) => void; onNext?: () => void;
  /** Panel header, a line of progress under it, and a way out of the session. */
  title?: string; icon?: IconName; back?: string | (() => void); right?: ReactNode; progress?: ReactNode; onEnd?: () => void;
}
export function Solver({ ex, mode, theme, onDone, onNext, title, icon = 'puzzle', back, right, progress, onEnd }: SolverProps) {
  const [fen, setFen] = useState(ex.fen);
  const [step, setStep] = useState(0); // index into solution (solver moves are even)
  const [state, setState] = useState<'solving' | 'checking' | 'solved' | 'failed' | 'replying'>('solving');
  const [said, setSaid] = useState<Said | null>(null);
  const [badge, setBadge] = useState<ReturnType<typeof badgeFor> | null>(null);
  const [tried, setTried] = useState<{ fen: string; uci: string; san: string } | null>(null); // the last wrong try, for "More"
  const say = (headline: string, body = '', mood: Mood = 'neutral', k?: MoveClass) => setSaid({ headline, body, mood, tone: k ?? 'good', k });
  const [hints, setHints] = useState(0);
  const [hintLv, setHintLv] = useState(0);
  const [replaying, setReplaying] = useState(false);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [highlights, setHighlights] = useState<Record<string, 'hl-good' | 'hl-bad' | 'hl-info'>>({});
  const [last, setLast] = useState<[string, string] | undefined>();
  const [recorded, setRecorded] = useState(false);
  const [userPlies, setUserPlies] = useState(0);
  const [promoted, setPromoted] = useState(false);
  const [threat, setThreat] = useState<ThreatInfo | null>(null);
  const [threatShown, setThreatShown] = useState(false);
  const [appData] = useAppData();
  const level = appData ? levelFor(appData.strength.rating, appData.settings.coachLevel) : 'beginner';
  const t0 = useRef(Date.now());
  const token = useRef(0);
  const side = new Chess(ex.fen).turn();
  const orientation = side === 'w' ? 'white' : 'black';
  const playout = ex.goal === 'win' || ex.goal === 'draw';
  const lastInfo = (() => {
    if (ex.prevFen && ex.lastMove) return { prevFen: ex.prevFen, uci: ex.lastMove };
    if (ex.gameId && ex.ply !== undefined && appData) {
      const m = appData.games.find((g) => g.id === ex.gameId)?.analysis?.moves.find((x) => x.ply === ex.ply! - 1);
      if (m && m.fenAfter.split(' ')[0] === ex.fen.split(' ')[0]) return { prevFen: m.fenBefore, uci: m.uci };
    }
    return null;
  })();
  const lastSq = (): [string, string] | undefined => (lastInfo ? [lastInfo.uci.slice(0, 2), lastInfo.uci.slice(2, 4)] : undefined);
  const lastText = lastInfo ? (() => { const san = sanOf(lastInfo.prevFen, lastInfo.uci); return { san, words: describeMove(lastInfo.prevFen, lastInfo.uci, side) }; })() : null;
  function replayLast() {
    if (!lastInfo || replaying) return;
    const mine = token.current;
    setReplaying(true); setArrows([]); setHighlights({});
    setFen(lastInfo.prevFen); setLast(undefined);
    setTimeout(() => {
      if (mine !== token.current) return;
      setFen(ex.fen); setLast(lastSq()); playSound('move'); setReplaying(false);
    }, 1100);
  }
  const defending = ex.goal === 'hold' || ex.theme === 'defense' || ex.theme === 'mating_threat';
  async function loadThreat(): Promise<ThreatInfo | null> {
    if (threat) return threat;
    const mine = token.current;
    try {
      const t = await explainThreat(coachEngine, ex.fen, level, ex.threat);
      if (mine === token.current || t) setThreat(t);
      return t;
    } catch { return null; }
  }
  async function revealThreat() {
    const t = await loadThreat();
    setThreatShown(true);
    if (t) say('They threaten this.', `${sanOf(flip(ex.fen), t.uci)}. ${defending ? 'Find the move that stops it.' : ''}`.trim(), 'thinking');
    if (t) setArrows([{ from: t.uci.slice(0, 2), to: t.uci.slice(2, 4), color: 'red' }]);
  }

  useEffect(() => {
    setFen(ex.fen); setStep(0); setState('solving'); setSaid(null); setBadge(null); setTried(null); setHints(0); setHintLv(0); setReplaying(false); setArrows([]); setHighlights({}); setLast(lastSq());
    setRecorded(false); setUserPlies(0); setPromoted(false); setThreat(null); setThreatShown(false); t0.current = Date.now(); token.current++;
    // A defence exercise: show where the threat comes from only on request (hint).
    return () => { token.current++; };
  }, [ex.id]);

  async function record(success: boolean) {
    if (recorded) return;
    setRecorded(true);
    const timeMs = Date.now() - t0.current;
    await recordAttempt(ex, { success, timeMs, hints, mode, theme });
    playSound(success ? 'good' : 'bad');
    onDone?.({ success, timeMs, hints });
  }

  function show(uci: string, color: Arrow['color'] = 'green') { setArrows([{ from: uci.slice(0, 2), to: uci.slice(2, 4), color }]); }

  async function onMove(uci: string) {
    if (state !== 'solving') return;
    const c = new Chess(fen);
    const mv = tryMove(c, uci);
    if (!mv) return;
    setArrows([]); setHighlights({});
    if (playout) return playoutMove(uci, c);
    const expected = ex.solution[step];
    const mine = ++token.current;
    let ok = uci === expected || (expected && uci.slice(0, 4) === expected.slice(0, 4) && !expected[4] && !uci[4]);
    if (!ok && c.isCheckmate()) ok = true;
    if (!ok) {
      setState('checking'); say(`${mv.san}?`, 'Let me check.', 'thinking');
      setFen(c.fen()); setLast([uci.slice(0, 2), uci.slice(2, 4)]);
      const r = await judgeTry(coachEngine, fen, expected, uci, 14, ex.source === 'bank' ? ex.solution.slice(step) : undefined).catch(() => null);
      if (mine !== token.current) return;
      // Any move that holds is a success when the task is to hold.
      const holds = ex.goal === 'hold' && !!r && r.verdict !== 'bad' && winPct(r.best.cp) - winPct(r.mine.cp) <= (ex.tolerance ?? 4);
      if (r?.verdict === 'best' || holds) {
        // An equally good move ends the exercise: the scripted replies no longer apply.
        say(`${mv.san} works too!`, `The main move was ${sanOf(fen, expected)}.`, 'cool', 'best');
        setState('solved'); setHighlights({ [uci.slice(2, 4)]: 'hl-good' }); void record(true);
        return;
      }
      const good = r?.verdict === 'good';
      const w = r ? tryWords(r) : { headline: `${mv.san} is not the move.`, body: 'Try again.' };
      say(w.headline, w.body, good ? 'neutral' : 'concerned', good ? 'good' : 'mistake');
      setBadge(badgeFor(uci.slice(2, 4), good ? 'good' : 'mistake')); setTried({ fen, uci, san: mv.san });
      if (good) playSound('good'); else void record(false);
      setTimeout(() => { if (mine !== token.current) return; setFen(fen); setLast(undefined); setBadge(null); setState('solving'); }, 1300);
      return;
    }
    // Correct
    playSound(mv.captured ? 'capture' : 'move');
    setFen(c.fen()); setLast([uci.slice(0, 2), uci.slice(2, 4)]); setHighlights({ [uci.slice(2, 4)]: 'hl-good' });
    const reply = ex.solution[step + 1];
    if (!reply || c.isGameOver()) {
      setState('solved'); success(); void record(true); return;
    }
    setState('replying');
    setTimeout(() => {
      if (mine !== token.current) return;
      tryMove(c, reply);
      setFen(c.fen()); setLast([reply.slice(0, 2), reply.slice(2, 4)]); setHighlights({});
      playSound('move');
      if (step + 2 >= ex.solution.length) { setState('solved'); success(); void record(true); return; }
      setStep(step + 2); setHintLv(0); setState('solving'); say('Correct!', 'Keep going. What now?', 'happy', 'best');
    }, 550);
  }

  useEffect(() => {
    if ((state === 'solved' || state === 'failed') && defending) { void loadThreat().then(() => setThreatShown(true)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  function success() { say(recorded ? 'You found it!' : 'Correct!', answerWords(ex.fen, ex.solution), hints ? 'happy' : 'cool', 'best'); }

  // ----- endgame play-out against the engine -----
  async function playoutMove(uci: string, c: Chess) {
    const mine = token.current;
    const wasPromo = uci.length === 5;
    const nowPromoted = promoted || wasPromo;
    setPromoted(nowPromoted);
    setFen(c.fen()); setLast([uci.slice(0, 2), uci.slice(2, 4)]);
    const plies = userPlies + 1;
    setUserPlies(plies);
    playSound(c.isCheck() ? 'check' : 'move');
    if (c.isCheckmate()) { finishPlayout(ex.goal === 'win', 'Checkmate!'); return; }
    if (c.isDraw() || c.isStalemate()) { finishPlayout(ex.goal === 'draw', c.isStalemate() ? 'Stalemate.' : 'The game is drawn.'); return; }
    setState('replying');
    try {
      const r = await playEngine.analyze(c.fen(), { depth: 16, movetime: 900 });
      if (mine !== token.current) return;
      const oppScore = scoreOf(r.lines[0]); // opponent's view
      const my = -oppScore;
      const reply = r.bestmove!;
      tryMove(c, reply);
      setFen(c.fen()); setLast([reply.slice(0, 2), reply.slice(2, 4)]);
      if (c.isCheckmate()) { finishPlayout(false, 'You were checkmated.'); return; }
      if (c.isDraw() || c.isStalemate()) { finishPlayout(ex.goal === 'draw', 'The game is drawn.'); return; }
      if (ex.goal === 'win') {
        const m = material(c);
        const m0 = material(new Chess(ex.fen));
        // "Bare king" only counts as converted if the opponent started with material to lose.
        const oppBare = (side === 'w' ? m.b : m.w) === 0 && (side === 'w' ? m0.b : m0.w) > 0;
        if (my < 120) { finishPlayout(false, 'The win slipped away.'); return; }
        if ((nowPromoted || (oppBare && ex.theme !== 'eg_mate')) && my >= 500 && ex.theme !== 'eg_mate') { finishPlayout(true, 'You turned it into a win!'); return; }
      } else {
        if (my <= -300) { finishPlayout(false, 'The draw slipped away.'); return; }
        if (plies >= 20) { finishPlayout(true, 'Held for twenty moves. Great defence!'); return; }
      }
      setState('solving');
      say(ex.goal === 'win' ? 'Keep going.' : 'Hold on.', ex.goal === 'win' ? (ex.theme === 'eg_mate' ? 'Play until checkmate.' : 'Promote a pawn or give checkmate.') : `${20 - plies} more ${plies === 19 ? 'move' : 'moves'}.`);
    } catch (e) { if (!(e instanceof EngineCancelled)) { setState('solving'); say('The engine stopped.', 'Take the move back with Try again.'); }; }
  }
  function finishPlayout(success: boolean, text: string) {
    setState(success ? 'solved' : 'failed'); say(text, success ? '' : 'Try it again.', success ? 'cool' : 'concerned', success ? 'best' : 'mistake'); void record(success);
  }

  async function hint() {
    if (playout) {
      setHints((h) => h + 1);
      const r = await coachEngine.analyze(fen, { depth: 16 });
      if (r.bestmove) { show(r.bestmove, 'blue'); say('Hint.', `Try ${sanOf(fen, r.bestmove)}. ${ideaShort(fen, r.bestmove, true)}`, 'thinking'); }
      return;
    }
    const exp = ex.solution[step];
    if (!exp) return;
    setHints((h) => h + 1);
    if (defending && !threatShown && step === 0) { await revealThreat(); return; }
    // Teaching hints: the idea first, then the piece, then the move.
    const hs = buildHints(fen, exp);
    const h = hs[Math.min(hintLv, hs.length - 1)];
    if (!h) { show(exp, 'blue'); return; }
    setHintLv((n) => n + 1);
    say('Hint.', h.text, 'thinking');
    setHighlights(h.highlights);
    setArrows(h.arrow ? [{ from: h.arrow.from, to: h.arrow.to, color: 'blue' }] : []);
  }
  function reveal() {
    token.current++;
    if (!recorded) void record(false);
    if (playout) { setState('failed'); say('No problem.', 'Try it again when you are ready.'); return; }
    // Animate the full solution from the start
    const c = new Chess(ex.fen);
    setFen(ex.fen); setLast(undefined); setHighlights({});
    show(ex.solution[0], 'green');
    setState('failed'); setBadge(null);
    say('Here is the answer.', answerWords(ex.fen, ex.solution), 'neutral', 'best');
    let i = 0;
    const my = token.current;
    const tick = () => {
      if (my !== token.current || i >= ex.solution.length) return;
      tryMove(c, ex.solution[i]);
      setFen(c.fen()); setLast([ex.solution[i].slice(0, 2), ex.solution[i].slice(2, 4)]); setArrows([]);
      i++;
      setTimeout(tick, 900);
    };
    setTimeout(tick, 1100);
  }
  function retry() { token.current++; setFen(ex.fen); setStep(0); setState('solving'); setSaid(null); setBadge(null); setHintLv(0); setArrows([]); setHighlights({}); setLast(lastSq()); setUserPlies(0); setPromoted(false); }

  const goalText = ex.goal === 'win' ? 'Win this position.' : ex.goal === 'draw' ? 'Hold the draw.' : ex.goal === 'hold' ? 'They have a threat. Find the move that holds.' : ex.played ? `You played ${sanOf(ex.fen, ex.played)} here. Find a better move.` : 'Find the best move.';
  const done = state === 'solved' || state === 'failed';
  const story = done && !playout ? storyFor(ex.fen, ex.solution, side, level) : null;
  return (
    <BoardLayout
      coach={<Says c={said ?? { headline: `${sideName(ex.fen)} to move.`, body: goalText, mood: 'thinking', tone: 'good' }} mark={said ? undefined : <SideMark side={side} />} voice={!!said && appData?.settings.voice} />}
      board={<Board fen={fen} orientation={orientation} movable={state === 'solving' && !replaying ? orientation : 'none'} onMove={onMove} lastMove={last} arrows={arrows} highlights={highlights} badge={badge ?? undefined} theme={appData?.settings.boardTheme} coords={appData?.settings.showCoords} />}
      panel={(
        <Panel title={title ?? ex.title ?? THEME_LABEL[ex.theme] ?? 'Exercise'} icon={icon} back={back} right={right}
          footer={(
            <div className="flex gap-2">
              {!done ? <>
                <button className="btn flex-1" onClick={hint} disabled={state !== 'solving'}><Icon name="bulb" size={20} />Hint</button>
                <button className="btn flex-1 whitespace-nowrap" onClick={reveal}>{playout ? 'Give up' : 'Show answer'}</button>
                {recorded && onNext && <button className="btn flex-1" onClick={onNext}>Next</button>}
              </> : <>
                <button className="btn flex-1" onClick={retry}>Try again</button>
                {onNext ? <button className="btn btn-primary flex-1" onClick={onNext}>Next</button> : <button className="btn btn-primary flex-1" onClick={() => history.back()}>Done</button>}
              </>}
            </div>
          )}>
          {progress && <div className="mb-3">{progress}</div>}
          <div className="flex items-center justify-between gap-2 text-sm">
            {lastText ? <span className="flex items-center gap-2 text-ink-300"><span>They played <b className="text-ink-100">{lastText.san}</b></span><button className="btn btn-sm" disabled={replaying || step > 0 || fen !== ex.fen} onClick={replayLast}><Icon name="retry" size={18} />Replay</button></span> : <span />}
            <span className="text-xs text-ink-300 tabular-nums">{ex.source === 'game' ? 'Your game' : ex.rating}</span>
          </div>
          {defending && !done && !threatShown && <button className="btn btn-sm mt-3" onClick={() => { setHints((h) => h + 1); void revealThreat(); }}>What are they threatening?</button>}
          {(done || tried || lastText || (playout && ex.explanation) || (threatShown && threat)) && (
            <More key={ex.id} className="mt-3">
              {tried && <WhyNot fen={tried.fen} uci={tried.uci} san={tried.san} level={level} />}
              {story && story.steps.length > 0 && (
                <div className="rounded-lg bg-ink-900 p-3 text-sm"><div className="label">Why the answer works</div>
                  <ol className="mt-1 space-y-1">{story.steps.map((x, j) => <li key={j}><span className="mr-1.5 text-ink-400">{j + 1}.</span><Explained text={x.text} /></li>)}</ol>
                  <p className="mt-1 text-ink-300">Result: <b className="text-ink-100">{story.result}</b>.</p></div>
              )}
              {threatShown && threat && (
                <div className="rounded-lg bg-ink-900 p-3 text-sm"><div className="label">Their threat</div><p className="mt-1"><Explained text={threat.summary} /></p>
                  <ol className="mt-1 space-y-0.5">{threat.steps.slice(0, 4).map((st, j) => <li key={j} className="text-ink-300"><span className="mr-1 text-ink-400">{j + 1}.</span><Explained text={st.text} /></li>)}</ol></div>
              )}
              {lastText && !done && <div className="rounded-lg bg-ink-900 p-3 text-sm"><div className="label">Their last move</div><p className="mt-1"><Explained text={lastText.words} /></p></div>}
              {(playout || done) && ex.explanation && <p className="rounded-lg bg-ink-900 p-3 text-sm"><Explained text={`${cap(ex.explanation)}.`} /></p>}
              {done && !playout && THEME_GUIDE[ex.theme] && <LessonBox theme={ex.theme} level={level} hasLast={!!lastInfo} />}
            </More>
          )}
          {onEnd && <button className="btn btn-ghost btn-sm mt-3" onClick={onEnd}>End session</button>}
        </Panel>
      )}
    />
  );
}
const flip = (fen: string) => { const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-'; return p.join(' '); };

function LessonBox({ theme, level, hasLast }: { theme: string; level: string; hasLast: boolean }) {
  const g = guideFor(theme, hasLast)!;
  return (
    <div className="rounded-lg bg-ink-900 p-3 text-sm">
      <div className="label">The lesson: {THEME_LABEL[theme] ?? theme}</div>
      <p className="mt-1 text-ink-100"><Explained text={g.what} /></p>
      <p className="mt-1 text-ink-300"><b className="text-ink-200">Spot it:</b> <Explained text={g.spot} /></p>
      <div className="mt-1 text-ink-300"><b className="text-ink-200">Ask yourself:</b><ul className="list-disc pl-5">{g.ask.map((a) => <li key={a}><Explained text={a} /></li>)}</ul></div>
      <p className="mt-1 text-ink-300"><b className="text-ink-200">Classic mistake:</b> <Explained text={g.trap} /></p>
      {level !== 'beginner' && g.deeper && <p className="mt-1 text-ink-300"><b className="text-ink-200">Deeper:</b> <Explained text={g.deeper} /></p>}
    </div>
  );
}
const cap = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replace(/[.!]+$/, '');
