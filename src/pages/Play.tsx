// PLAY: games against Stockfish-powered opponents. Finished games are saved
// and analysed automatically; an unfinished game survives a page reload.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Color } from 'chess.js';
import { Board } from '../ui/Board';
import { MoveList } from '../ui/MoveList';
import { Page, Card, Segmented, Modal, Spinner, Stat } from '../ui/common';
import { LEVELS, PERSONALITIES, chooseMove, levelById, recommendLevel } from '../engine/opponent';
import { playEngine } from '../engine/browser';
import { EngineCancelled } from '../engine/uci';
import { games, kv } from '../store/db';
import { useAppData } from '../services/data';
import { analyzeSoon, setAnalysisPaused } from '../services/analysisQueue';
import { playSound } from '../services/sound';
import { tryMove, uid, START_FEN, opp } from '../chess/util';
import { identifyOpening } from '../openings/identify';
import { scoreFor } from '../analysis/strength';
import { go } from '../services/router';
import { findBookLine, type BookLine } from '../openings/lines';
import { teachMove } from '../openings/teachLine';
import { analyzeCandidates, compareMoves, type Comparison } from '../coach/compare';
import { coachEngine } from '../engine/browser';
import { WhyBetter } from '../ui/WhyBetter';
import { Explained } from '../ui/Explained';
import { MiniBoard } from '../ui/MiniBoard';
import type { GameRecord, MoveClass } from '../analysis/types';
import { useCoach } from '../services/coach';
import { scoreOf, winPct } from '../engine/uci';
import { classOf } from '../analysis/review';
import { isBookPosition } from '../openings/identify';
import { badgeFor } from '../ui/classes';
import { biggestThreat } from '../coach/positional';

/** An opening line from a list of UCI moves (nemesis bots, repertoire holes). */
function movesLine(csv: string, name?: string, color?: string): BookLine | undefined {
  const uci = decodeURIComponent(csv).split(',').filter(Boolean);
  const c = new Chess();
  const san: string[] = [];
  for (const u of uci) { const m = tryMove(c, u); if (!m) return undefined; san.push(m.san); }
  return { id: 'moves-' + uci.join(''), name: name ? decodeURIComponent(name) : 'Your line', color: (color === 'b' ? 'b' : 'w'), uci, san, notes: {} };
}
function levelForElo(elo: number) { return LEVELS.reduce((a, b) => (Math.abs(b.elo - elo) < Math.abs(a.elo - elo) ? b : a)); }

interface Setup { levelId: string; personality: string; color: 'w' | 'b' | 'random'; tc: string; takebacks: boolean; masterMs: number; coach?: boolean; blind?: 0 | 1 | 2 | 3 }
interface Live {
  id: string;
  setup: Setup;
  userColor: Color;
  moves: string[];
  times: number[];
  clock: { w: number; b: number } | null;
  inc: number;
  turnStart: number;
  takebacks: number;
  startedAt: number;
  over?: { result: GameRecord['result']; reason: string };
  /** Rewind & replay / finish-what-you-started: the game starts from this position. */
  startFen?: string;
  /** Coach mode: feedback on your last move. */
  feedback?: { ply: number; cls: MoveClass; san: string; bestSan: string; bestUci: string; text: string } | null;
  /** Opening-line practice: the bot plays these moves while you stay in the line. */
  book?: { lineId: string; name: string; uci: string[]; notes: Record<number, string>; deviated?: { ply: number; book: string; played: string } };
}

const TCS: { id: string; label: string; base: number; inc: number }[] = [
  { id: 'none', label: 'No clock', base: 0, inc: 0 },
  { id: '10+0', label: '10 min', base: 600000, inc: 0 },
  { id: '15+10', label: '15 | 10', base: 900000, inc: 10000 },
  { id: '30+0', label: '30 min', base: 1800000, inc: 0 },
];
const DEFAULT_SETUP: Setup = { levelId: 'l4', personality: 'balanced', color: 'random', tc: '15+10', takebacks: true, masterMs: 1500, coach: true, blind: 0 };

function fenOf(moves: string[], start?: string) {
  const c = new Chess(start);
  for (const m of moves) tryMove(c, m);
  return c;
}
const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function PlayPage({ route = [] }: { route?: string[] }) {
  const [data] = useAppData();
  const bookLine: BookLine | undefined = route[0] === 'line' && route[1] && data ? findBookLine(route[1], data.repertoire)
    : route[0] === 'moves' && route[1] ? movesLine(route[1], route[2], route[3]) : undefined;
  // Rewind & replay: play on from a position of one of your games against a bot near your opponent's rating.
  const fromFen = route[0] === 'from' && route[1] ? route[1] : undefined;
  const fromElo = route[0] === 'from' && route[2] ? Number(route[2]) : undefined;
  const fromColor = route[0] === 'from' ? (route[3] as Color | undefined) ?? (fromFen ? (fromFen.split(' ')[1] as Color) : undefined) : undefined;
  const coachData = useCoach(data);
  const [why, setWhy] = useState<{ ply: number; c: Comparison } | null>(null);
  const [whyBusy, setWhyBusy] = useState(false);
  const [setup, setSetup] = useState<Setup>(DEFAULT_SETUP);
  const [live, setLive] = useState<Live | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<null | 'resign' | 'abandon'>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const token = useRef(0);
  const [hint, setHint] = useState<{ from: string; to: string; color: 'green' | 'red' }[] | null>(null);
  const [hintMsg, setHintMsg] = useState('');
  const [peek, setPeek] = useState(false);
  useEffect(() => { setHint(null); setHintMsg(''); }, [live?.moves.length]);
  const liveRef = useRef<Live | null>(null);
  liveRef.current = live;

  // Restore an unfinished game and the last setup.
  useEffect(() => {
    (async () => {
      const s = await kv.get<Setup>('playSetup');
      if (s) setSetup({ ...DEFAULT_SETUP, ...s, ...(fromElo ? { levelId: levelForElo(fromElo).id } : {}) });
      else if (fromElo) setSetup({ ...DEFAULT_SETUP, levelId: levelForElo(fromElo).id });
      const l = await kv.get<Live>('liveGame');
      if (l && !l.over && !fromFen && !bookLine) setLive({ ...l, turnStart: Date.now() });
      setLoaded(true);
    })();
  }, []);
  useEffect(() => { if (loaded) void kv.set('liveGame', live && !live.over ? live : null); }, [live, loaded]);
  // Background game analysis waits while you play, so the engine answers quickly (matters on phones).
  useEffect(() => { setAnalysisPaused(!!live && !live.over); return () => setAnalysisPaused(false); }, [!!live, live?.over]);

  const rec = useMemo(() => {
    if (!data) return null;
    const recent = data.games.filter((g) => g.opponent.kind === 'ai').slice(-8);
    const sc = recent.length ? recent.reduce((a, g) => a + (scoreFor(g) ?? 0), 0) / recent.length : null;
    return recommendLevel(data.strength.rating, sc);
  }, [data]);

  const chess = useMemo(() => fenOf(live?.moves ?? [], live?.startFen), [live?.moves, live?.startFen]);
  const fen = chess.fen();
  const sans = useMemo(() => chess.history(), [chess]);
  const turn = chess.turn();
  const userTurn = !!live && !live.over && turn === live.userColor;

  // Clock tick
  useEffect(() => {
    if (!live?.clock || live.over) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [live?.clock, live?.over]);
  const remaining = (c: Color) => {
    if (!live?.clock) return 0;
    const base = live.clock[c];
    return !live.over && turn === c ? base - (now - live.turnStart) : base;
  };
  // Flag fall
  useEffect(() => {
    if (!live?.clock || live.over) return;
    if (remaining(turn) <= 0) {
      const c = fenOf(live.moves, live.startFen);
      const winnerHasMaterial = c.board().flat().some((p) => p && p.color !== turn && p.type !== 'k');
      finish({ ...live }, winnerHasMaterial ? (turn === 'w' ? '0-1' : '1-0') : '1/2-1/2', winnerHasMaterial ? `${turn === live.userColor ? 'You' : 'The engine'} lost on time` : 'Time out vs insufficient material');
    }
  });

  function start() {
    const book = live?.book && !bookLine ? { ...live.book, deviated: undefined } : bookLine ? { lineId: bookLine.id, name: bookLine.name, uci: bookLine.uci, notes: bookLine.notes } : undefined;
    const lineColor = bookLine?.color ?? (live?.book ? live.userColor : undefined);
    const userColor: Color = fromColor ?? lineColor ?? (setup.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : setup.color);
    setWhy(null);
    const tc = TCS.find((t) => t.id === setup.tc)!;
    token.current++;
    playEngine.cancelAll();
    playEngine.newGame();
    setSavedId(null); setViewPly(null); setEngineError(null);
    setFlipped(userColor === 'b');
    setLive({
      id: uid(), setup, userColor, moves: [], times: [], clock: tc.base ? { w: tc.base, b: tc.base } : null, inc: tc.inc,
      turnStart: Date.now(), takebacks: 0, startedAt: Date.now(), book: fromFen ? undefined : book, startFen: fromFen, feedback: null,
    });
    void kv.set('playSetup', setup);
    window.scrollTo({ top: 0 });
  }

  function endReason(c: Chess): { result: GameRecord['result']; reason: string } | undefined {
    if (c.isCheckmate()) return { result: c.turn() === 'w' ? '0-1' : '1-0', reason: 'Checkmate' };
    if (c.isStalemate()) return { result: '1/2-1/2', reason: 'Stalemate' };
    if (c.isThreefoldRepetition()) return { result: '1/2-1/2', reason: 'Threefold repetition' };
    if (c.isInsufficientMaterial()) return { result: '1/2-1/2', reason: 'Insufficient material' };
    if (c.isDraw()) return { result: '1/2-1/2', reason: '50-move rule' };
    return undefined;
  }

  function applyMove(l: Live, uci: string): Live | null {
    const c = fenOf(l.moves, l.startFen);
    const mover = c.turn();
    const mv = tryMove(c, uci);
    if (!mv) return null;
    const spent = Date.now() - l.turnStart;
    let clock = l.clock;
    if (clock) clock = { ...clock, [mover]: clock[mover] - spent + l.inc };
    playSound(c.isCheck() ? 'check' : mv.captured ? 'capture' : 'move');
    const next: Live = { ...l, moves: [...l.moves, uci], times: [...l.times, spent], clock, turnStart: Date.now() };
    const end = endReason(c);
    if (end) { finish(next, end.result, end.reason); return null; }
    return next;
  }

  async function finish(l: Live, result: GameRecord['result'], reason: string) {
    token.current++;
    playEngine.cancelAll();
    playSound('end');
    const done = { ...l, over: { result, reason } };
    setLive(done);
    setThinking(false);
    if (l.moves.length < 2) return; // nothing worth saving
    const level = levelById(l.setup.levelId);
    const pers = PERSONALITIES.find((p) => p.id === l.setup.personality)!;
    const c = fenOf(l.moves, l.startFen);
    const settings = data?.settings;
    const userName = settings?.playerName || 'You';
    const oppName = `ChessMind ${level.name}${pers.id !== 'balanced' ? ` (${pers.name})` : ''}`;
    c.header('Event', 'ChessMind training game', 'Site', 'ChessMind', 'Date', new Date(l.startedAt).toISOString().slice(0, 10).replace(/-/g, '.'),
      'White', l.userColor === 'w' ? userName : oppName, 'Black', l.userColor === 'b' ? userName : oppName, 'Result', result,
      'TimeControl', l.setup.tc === 'none' ? '-' : `${TCS.find((t) => t.id === l.setup.tc)!.base / 1000}+${l.inc / 1000}`, 'Termination', reason);
    const rec: GameRecord = {
      id: l.id, date: l.startedAt, source: 'play', pgn: c.pgn(), moves: l.moves, sans: c.history(), times: l.times, startFen: l.startFen,
      userColor: l.userColor, result, termination: reason,
      opponent: { kind: 'ai', name: oppName, levelId: level.id, personality: pers.id, elo: level.elo },
      timeControl: l.setup.tc, opening: l.startFen ? undefined : identifyOpening(l.moves), takebacks: l.takebacks,
      book: l.book ? { lineId: l.book.lineId, name: l.book.name, plies: l.book.uci.length, deviated: l.book.deviated } : undefined,
    };
    await games.put(rec);
    setSavedId(rec.id);
    if (settings?.autoAnalyze !== false) analyzeSoon(rec.id);
  }

  // Engine's turn
  useEffect(() => {
    if (!live || live.over || turn === live.userColor) return;
    const my = ++token.current;
    setThinking(true);
    const level = levelById(live.setup.levelId);
    const lvl = level.movetime ? { ...level, movetime: live.setup.masterMs } : level;
    const t0 = Date.now();
    const inBook = live.book && !live.book.deviated && live.moves.length < live.book.uci.length && live.book.uci.slice(0, live.moves.length).join(' ') === live.moves.join(' ');
    const pick = inBook ? Promise.resolve({ uci: live.book!.uci[live.moves.length] }) : chooseMove(playEngine, fen, lvl, live.setup.personality);
    pick
      .then(async (choice) => {
        // Feel natural: don't answer instantly (but never wait on a clock that is ticking for real).
        const wait = Math.max(0, (live.clock ? 250 : inBook ? 700 : 450) - (Date.now() - t0));
        if (wait) await new Promise((r) => setTimeout(r, wait));
        const cur = liveRef.current;
        if (my !== token.current || !cur || cur.id !== live.id || cur.over) return;
        setThinking(false);
        const next = applyMove(cur, choice.uci);
        if (next) setLive(next);
      })
      .catch((e) => {
        if (e instanceof EngineCancelled || my !== token.current) return;
        setThinking(false);
        setEngineError(`The engine failed to respond: ${(e as Error).message}. Reload the page to restart it.`);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live?.id, live?.moves.length, live?.over]);

  function userMove(uci: string) {
    if (!live || !userTurn || viewPly !== null) return;
    let base = live;
    const ply = live.moves.length;
    if (live.book && !live.book.deviated && ply < live.book.uci.length && uci !== live.book.uci[ply])
      base = { ...live, book: { ...live.book, deviated: { ply, book: live.book.uci[ply], played: uci } } };
    const fenBefore = fen;
    const next = applyMove(base, uci);
    if (next) { setLive({ ...next, feedback: null }); if (live.setup.coach) void coachFeedback(fenBefore, uci, ply, next.id); }
    else if (base !== live) setLive((l) => (l ? { ...l, book: base.book } : l));
  }
  /** Coach mode: grade the move you just played, like a live game review. */
  async function coachFeedback(fenBefore: string, uci: string, ply: number, id: string) {
    try {
      const b = await coachEngine.analyze(fenBefore, { depth: 11, multipv: 2 });
      const best = b.lines[0];
      const after = new Chess(fenBefore); const mv = tryMove(after, uci);
      if (!mv || !best) return;
      const a = after.isGameOver() ? null : await coachEngine.analyze(after.fen(), { depth: 11 });
      const bestCp = scoreOf(best);
      const mine = a ? -scoreOf(a.lines[0]) : after.isCheckmate() ? 10000 : 0;
      const bestPlayed = best.pv[0] === uci;
      const winLoss = bestPlayed ? 0 : Math.max(0, winPct(bestCp) - winPct(mine));
      const second = b.lines[1];
      const cls = classOf(winLoss, { book: isBookPosition(after.fen()), forced: new Chess(fenBefore).moves().length === 1, bestPlayed, missed: false, nearBest: !!second && second.pv[0] === uci && winPct(bestCp) - winPct(scoreOf(second)) < 2,
        onlyMove: bestPlayed && !!second && winPct(bestCp) - winPct(scoreOf(second)) >= 15 && winPct(bestCp) > 15 && winPct(bestCp) < 90 });
      const bestSan = new Chess(fenBefore).move({ from: best.pv[0].slice(0, 2), to: best.pv[0].slice(2, 4), promotion: (best.pv[0][4] ?? undefined) as 'q' | undefined }).san;
      const reply = a?.lines[0]?.pv[0];
      const replySan = reply ? new Chess(after.fen()).move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: (reply[4] ?? undefined) as 'q' | undefined }).san : '';
      const text = ['blunder', 'mistake'].includes(cls) ? `${mv.san} is ${cls === 'blunder' ? 'a blunder' : 'a mistake'}.${replySan ? ` They can answer ${replySan}.` : ''} ${bestSan} was better.` : cls === 'inaccuracy' ? `${mv.san} is an inaccuracy; ${bestSan} was more precise.` : cls === 'great' ? `${mv.san}: great move, the only good one!` : cls === 'best' ? `${mv.san} is the best move.` : cls === 'book' ? `${mv.san}: book move.` : `${mv.san} is ${cls}.`;
      setLive((l) => (l && l.id === id && l.moves.length > ply ? { ...l, feedback: { ply, cls, san: mv.san, bestSan, bestUci: best.pv[0], text } } : l));
      if (['blunder', 'mistake'].includes(cls)) playSound('bad');
    } catch { /* engine busy */ }
  }
  async function explainDeviation() {
    const d = live?.book?.deviated;
    if (!live || !d) return;
    setWhyBusy(true);
    try {
      const f = fenOf(live.moves.slice(0, d.ply), live.startFen).fen();
      const cands = await analyzeCandidates(coachEngine, f, [d.book, d.played], 14);
      const b = cands.find((x) => x.uci === d.book), m = cands.find((x) => x.uci === d.played);
      if (b && m) setWhy({ ply: d.ply, c: compareMoves(f, b, m) });
    } catch { /* engine busy */ } finally { setWhyBusy(false); }
  }

  function takeback() {
    if (!live || live.over || !live.setup.takebacks) return;
    token.current++;
    playEngine.cancelAll();
    setThinking(false);
    // Remove the engine reply (if it has moved) and the user's last move.
    const n = live.moves.length;
    const back = turn === live.userColor ? 2 : 1;
    const firstMover = live.startFen ? new Chess(live.startFen).turn() : 'w';
    const keep = Math.max(firstMover === live.userColor ? 0 : 1, n - back);
    if (keep >= n) return;
    const book = live.book && live.book.deviated && live.book.deviated.ply >= keep ? { ...live.book, deviated: undefined } : live.book;
    if (book !== live.book) setWhy(null);
    setLive({ ...live, book, moves: live.moves.slice(0, keep), times: live.times.slice(0, keep), turnStart: Date.now(), takebacks: live.takebacks + 1 });
    setViewPly(null);
  }
  function offerDraw() {
    if (!live || live.over) return;
    // The engine accepts only if the position is genuinely level and the game is under way.
    playEngine.analyze(fen, { depth: 12 }).then((r) => {
      const s = r.lines[0]?.cp ?? (r.lines[0]?.mate ? 9999 * Math.sign(r.lines[0].mate) : 0);
      const engineView = turn === live.userColor ? -s : s;
      if (live.moves.length >= 40 && Math.abs(engineView) <= 30) finish(live, '1/2-1/2', 'Draw agreed');
      else alert(engineView > 30 ? 'The engine declines: it thinks it is better.' : live.moves.length < 40 ? 'The engine declines: too early for a draw (before move 20).' : 'The engine declines.');
    }).catch(() => undefined);
  }

  const shownFen = viewPly === null ? fen : fenOf(live!.moves.slice(0, viewPly + 1), live!.startFen).fen();
  const lastIdx = viewPly ?? (live ? live.moves.length - 1 : -1);
  const last = live && lastIdx >= 0 ? live.moves[lastIdx] : undefined;
  const orientation = flipped ? 'black' : 'white';
  const level = levelById((live?.setup ?? setup).levelId);
  const pers = PERSONALITIES.find((p) => p.id === (live?.setup ?? setup).personality)!;
  const top: Color = flipped ? 'w' : 'b';
  const bottom = opp(top);
  const playerLabel = (c: Color) => (live ? (c === live.userColor ? (data?.settings.playerName || 'You') : `${level.name} · ${pers.name}`) : '');

  const Clock = ({ c }: { c: Color }) => {
    if (!live?.clock) return null;
    const ms = remaining(c);
    const active = !live.over && turn === c;
    return <div className={`rounded-lg px-3 py-1 font-mono text-lg tabular-nums ${active ? (ms < 30000 ? 'bg-blunder/80 text-white' : 'bg-ink-100 text-ink-900') : 'bg-ink-800 text-ink-300'}`}>{fmtClock(ms)}</div>;
  };
  const PlayerRow = ({ c }: { c: Color }) => (
    <div className="flex items-center justify-between gap-2 py-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className={`h-3 w-3 rounded-full ring-1 ring-black/30 ${c === 'w' ? 'bg-ink-100' : 'bg-ink-950 ring-ink-500'}`} />
        <span className="truncate text-sm font-semibold">{playerLabel(c)}</span>
        {live && c !== live.userColor && thinking && <Spinner />}
      </div>
      <Clock c={c} />
    </div>
  );

  if (!loaded) return <Page title="Play"><Spinner /></Page>;

  if (!live) {
    return (
      <Page title={bookLine ? 'Play the line' : 'Play'} subtitle={bookLine ? 'The bot plays the opening line with you, then the game goes on as a real game. Afterwards the review shows where it went wrong.' : 'Play a serious game against a Stockfish-powered opponent. Every finished game is analysed and feeds your training plan.'}>
        {fromFen && (
          <Card className="mb-5 card-hi !border-brass-600/60">
            <div className="font-semibold">⟲ Rewind &amp; replay</div>
            <p className="mt-1 text-sm text-ink-300">The game restarts from the position where it went wrong in your game{fromElo ? `, against a bot near your opponent's rating (~${fromElo})` : ''}. Play the better move this time and win it.</p>
            <div className="mt-3 w-40"><MiniBoard fen={decodeURIComponent(fromFen)} coords={false} orientation={fromColor === 'b' ? 'black' : 'white'} /></div>
          </Card>
        )}
        {!fromFen && !bookLine && coachData && (coachData.holes.some((h) => h.kind === 'bad_score') || coachData.skills.lines.some((l) => l.samples >= 3)) && (
          <Card className="mb-5" title="Nemesis bots" right={<span className="text-xs text-ink-400">the openings that beat you most</span>}>
            <div className="flex flex-wrap gap-2">
              {coachData.holes.filter((h) => h.kind === 'bad_score').slice(0, 4).map((h) => (
                <button key={h.path.join()} className="btn btn-sm" onClick={() => go(`play/moves/${encodeURIComponent(h.uciPath.join(','))}/${encodeURIComponent(h.path.slice(-3).join(' '))}/${h.color}`)}>{h.color === 'w' ? '♔' : '♚'} {h.path.join(' ')} <span className="text-ink-400">({Math.round(h.games)} games)</span></button>
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-400">The bot steers into the exact line where you score worst, then plays on. Coach mode shows where you go wrong.</p>
          </Card>
        )}
        {bookLine && (
          <Card className="mb-5 card-hi">
            <div className="font-semibold">{bookLine.name} <span className="text-ink-400 text-sm">as {bookLine.color === 'w' ? 'White' : 'Black'}</span></div>
            <p className="mt-1 text-sm text-ink-300">The bot plays its side of the line ({bookLine.san.length} moves) exactly. Play your side from memory; if you leave the line, I'll show you where and why the book move is better. After the line, the bot plays on at the strength you choose.</p>
            <p className="mt-1 font-mono text-xs text-ink-400">{bookLine.san.map((x, i) => `${i % 2 === 0 ? `${i / 2 + 1}.` : ''}${x}`).join(' ')}</p>
          </Card>
        )}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
          <Card title="Opponent strength" right={rec && <button className="btn btn-sm" onClick={() => setSetup({ ...setup, levelId: rec.id })}>Use recommended: {rec.name}</button>}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {LEVELS.map((l) => (
                <button key={l.id} onClick={() => setSetup({ ...setup, levelId: l.id })}
                  className={`rounded-xl border p-3 text-left transition-colors ${setup.levelId === l.id ? 'border-brass-500 bg-brass-500/10' : 'border-ink-700 hover:border-ink-500 bg-ink-900/40'}`}>
                  <div className="flex items-baseline justify-between">
                    <span className="font-semibold">{l.name}{rec?.id === l.id && <span className="ml-2 chip text-brass-300 border-brass-600">recommended</span>}</span>
                    <span className="text-xs text-ink-400 tabular-nums">~{l.elo}</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-300">{l.blurb}</p>
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink-400">Ratings are approximate guides for choosing an opponent, not calibrated against human rating pools. The recommendation aims for a level you score about 50% against.</p>
          </Card>
          <div className="space-y-5">
            <Card title="Playing style">
              <div className="grid gap-2">
                {PERSONALITIES.map((p) => (
                  <button key={p.id} onClick={() => setSetup({ ...setup, personality: p.id })}
                    className={`rounded-xl border px-3 py-2 text-left ${setup.personality === p.id ? 'border-brass-500 bg-brass-500/10' : 'border-ink-700 hover:border-ink-500'}`}>
                    <div className="text-sm font-semibold">{p.name}</div>
                    <div className="text-xs text-ink-300">{p.blurb}</div>
                  </button>
                ))}
              </div>
            </Card>
            <Card title="Game">
              <div className="space-y-4">
                {!bookLine && <div><div className="label mb-2">Your colour</div>
                  <Segmented value={setup.color} onChange={(v) => setSetup({ ...setup, color: v })} options={[{ value: 'w', label: 'White' }, { value: 'random', label: 'Random' }, { value: 'b', label: 'Black' }]} /></div>}
                <div><div className="label mb-2">Time control</div>
                  <Segmented value={setup.tc} onChange={(v) => setSetup({ ...setup, tc: v })} options={TCS.map((t) => ({ value: t.id, label: t.label }))} /></div>
                {level.movetime && (
                  <div><div className="label mb-2">Engine thinking time</div>
                    <Segmented value={String(setup.masterMs)} onChange={(v) => setSetup({ ...setup, masterMs: Number(v) })} options={[500, 1500, 3000, 6000].map((ms) => ({ value: String(ms), label: `${ms / 1000}s` }))} /></div>
                )}
                <label className="flex items-center gap-2 text-sm text-ink-200">
                  <input type="checkbox" checked={setup.takebacks} onChange={(e) => setSetup({ ...setup, takebacks: e.target.checked })} className="accent-brass-400" />
                  Allow takebacks <span className="text-ink-400 text-xs">(takebacks reduce how much a win counts toward your estimate)</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-ink-200">
                  <input type="checkbox" checked={!!setup.coach} onChange={(e) => setSetup({ ...setup, coach: e.target.checked })} className="accent-brass-400" />
                  Coach mode <span className="text-ink-400 text-xs">(every move graded as you play, hints, retry your mistakes)</span>
                </label>
                <div><div className="label mb-2">Blindfold</div>
                  <Segmented value={String(setup.blind ?? 0)} onChange={(v) => setSetup({ ...setup, blind: Number(v) as 0 | 1 | 2 | 3 })} options={[{ value: '0', label: 'Off' }, { value: '1', label: 'Ghost' }, { value: '2', label: 'Kings only' }, { value: '3', label: 'Blind' }]} /></div>
                <button className="btn btn-primary w-full py-3 text-base" onClick={start}>Start game</button>
              </div>
            </Card>
          </div>
        </div>
      </Page>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1280px] px-2 sm:px-6 py-3 sm:py-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        <div className="mx-auto w-full max-w-[min(100%,calc(100vh-170px))]">
          <PlayerRow c={top} />
          <Board fen={shownFen} orientation={orientation} movable={userTurn && viewPly === null ? (live.userColor === 'w' ? 'white' : 'black') : 'none'}
            onMove={userMove} lastMove={last ? [last.slice(0, 2), last.slice(2, 4)] : undefined} blind={peek || live.over ? 0 : live.setup.blind}
            badge={live.feedback && viewPly === null && live.moves[live.feedback.ply] ? badgeFor(live.moves[live.feedback.ply].slice(2, 4), live.feedback.cls) : undefined}
            arrows={hint ? hint : undefined}
            theme={data?.settings.boardTheme} coords={data?.settings.showCoords} animation={data?.settings.animation} />
          <PlayerRow c={bottom} />
        </div>
        <div className="space-y-3">
          <Card>
            <div className="flex items-center justify-between">
              <div>
                <div className="label">Opponent</div>
                <div className="font-semibold">{level.name} <span className="text-ink-400 text-xs">~{level.elo}</span></div>
                <div className="text-xs text-ink-300">{pers.name}</div>
              </div>
              <div className="text-right text-xs text-ink-400">{live.over ? live.over.reason : thinking ? 'Thinking…' : userTurn ? 'Your move' : ''}</div>
            </div>
            {engineError && <p className="mt-2 text-sm text-blunder">{engineError}</p>}
          </Card>
          {live.book && <BookPanel live={live} why={why} whyBusy={whyBusy} onWhy={explainDeviation} />}
          {live.setup.coach && !live.over && (
            <Card>
              <div className="flex items-center justify-between"><span className="label">Coach mode</span>
                <span className="flex gap-1">
                  <button className="btn btn-sm" disabled={!userTurn} onClick={() => { const t = biggestThreat(fen, live.userColor === 'w' ? 'b' : 'w'); setHint(t ? [{ from: t.uci.slice(0, 2), to: t.uci.slice(2, 4), color: 'red' }] : []); setHintMsg(t ? `Their threat: ${t.san}.` : 'No direct threat: improve your worst piece or make a plan.'); }}>Threat?</button>
                  <button className="btn btn-sm" disabled={!userTurn} onClick={async () => { const r = await coachEngine.analyze(fen, { depth: 12 }); const u = r.lines[0]?.pv[0]; if (u) { setHint([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'green' }]); setHintMsg('The engine\'s move (counts as a hint).'); setLive((l) => (l ? { ...l, takebacks: l.takebacks + 1 } : l)); } }}>Hint</button>
                  {live.setup.blind ? <button className="btn btn-sm" onMouseDown={() => setPeek(true)} onMouseUp={() => setPeek(false)} onTouchStart={() => setPeek(true)} onTouchEnd={() => setPeek(false)}>Peek</button> : null}
                </span></div>
              {hintMsg && <p className="mt-1 text-xs text-ink-300">{hintMsg}</p>}
              {live.feedback ? (
                <div className="mt-2 text-sm">
                  <p><span className={`font-bold cls-${live.feedback.cls}`}>{live.feedback.text}</span></p>
                  {['blunder', 'mistake', 'inaccuracy'].includes(live.feedback.cls) && live.setup.takebacks && <button className="btn btn-sm mt-2" onClick={() => { takeback(); setHint([{ from: live.feedback!.bestUci.slice(0, 2), to: live.feedback!.bestUci.slice(2, 4), color: 'green' }]); }}>↻ Retry this move</button>}
                </div>
              ) : <p className="mt-2 text-xs text-ink-400">{userTurn ? 'Your move: I\'ll grade it as soon as you play.' : 'Checking…'}</p>}
            </Card>
          )}
          <Card className="!p-2">
            <div className="h-[130px] sm:h-[220px] lg:h-[320px]">
              <MoveList sans={sans} current={viewPly ?? sans.length - 1} onSelect={(i) => setViewPly(i === sans.length - 1 ? null : i)} />
            </div>
            <div className="mt-2 flex justify-between gap-1 border-t border-ink-700 pt-2">
              <button className="btn btn-ghost btn-sm" aria-label="First move" onClick={() => setViewPly(sans.length ? 0 : null)}>⏮</button>
              <button className="btn btn-ghost btn-sm" aria-label="Previous move" onClick={() => setViewPly((v) => Math.max(0, (v ?? sans.length - 1) - 1))}>◀</button>
              <button className="btn btn-ghost btn-sm" aria-label="Next move" onClick={() => setViewPly((v) => (v === null || v + 1 >= sans.length - 1 ? null : v + 1))}>▶</button>
              <button className="btn btn-ghost btn-sm" aria-label="Last move" onClick={() => setViewPly(null)}>⏭</button>
              <button className="btn btn-ghost btn-sm" aria-label="Flip board" onClick={() => setFlipped((f) => !f)}>⇅</button>
            </div>
          </Card>
          {!live.over ? (
            <div className="grid grid-cols-2 gap-2">
              <button className="btn" disabled={!live.setup.takebacks || live.moves.length < (live.userColor === 'w' ? 1 : 2)} onClick={takeback}>↶ Takeback</button>
              <button className="btn" onClick={offerDraw} disabled={live.moves.length < 2}>½ Offer draw</button>
              <button className="btn" onClick={() => setConfirm('resign')} disabled={live.moves.length < 2}>⚑ Resign</button>
              <button className="btn" onClick={() => setConfirm('abandon')}>↻ Restart</button>
            </div>
          ) : (
            <Card className="border-brass-600/60">
              <div className="text-center">
                <div className="h-display text-2xl">{live.over.result === '1/2-1/2' ? 'Draw' : (live.over.result === '1-0') === (live.userColor === 'w') ? 'You won' : 'You lost'}</div>
                <div className="text-sm text-ink-300 mt-1">{live.over.reason} · {live.over.result}</div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button className="btn btn-primary" disabled={!savedId} onClick={() => savedId && go(`review/${savedId}`)}>Review game</button>
                <button className="btn" onClick={start}>Rematch</button>
                <button className="btn col-span-2" onClick={() => setLive(null)}>New opponent</button>
              </div>
              {savedId && <p className="mt-3 text-xs text-ink-400 text-center">Saved. Analysis runs in the background; your weakness profile updates when it finishes.</p>}
            </Card>
          )}
          {live.takebacks > 0 && <p className="text-xs text-ink-400">Takebacks used: {live.takebacks}</p>}
          {!live.over && data && (
            <div className="grid grid-cols-2 gap-3 card p-3">
              <Stat label="Your estimate" value={data.strength.rating} sub={data.strength.provisional ? 'provisional' : `±${data.strength.deviation}`} />
              <Stat label="Opponent" value={`~${level.elo}`} sub={pers.name} />
            </div>
          )}
        </div>
      </div>
      <Modal open={confirm !== null} onClose={() => setConfirm(null)} title={confirm === 'resign' ? 'Resign this game?' : 'Abandon and restart?'}>
        <p className="text-sm text-ink-300">{confirm === 'resign' ? 'The game will be saved as a loss and analysed.' : 'The current game will not be saved.'}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="btn btn-primary" onClick={() => {
            const c = confirm; setConfirm(null);
            if (c === 'resign') finish(live, live.userColor === 'w' ? '0-1' : '1-0', `${data?.settings.playerName || 'You'} resigned`);
            else { token.current++; playEngine.cancelAll(); setThinking(false); setLive(null); }
          }}>{confirm === 'resign' ? 'Resign' : 'Restart'}</button>
        </div>
      </Modal>
    </div>
  );
}
export { START_FEN };

/** While playing a line: where you are in it, why the last book move was played, and where you left it. */
function BookPanel({ live, why, whyBusy, onWhy }: { live: Live; why: { ply: number; c: Comparison } | null; whyBusy: boolean; onWhy: () => void }) {
  const b = live.book!;
  const n = live.moves.length;
  const inLine = !b.deviated && n <= b.uci.length && b.uci.slice(0, n).join(' ') === live.moves.join(' ');
  const lastIdx = Math.min(n, b.uci.length) - 1;
  const teach = inLine && lastIdx >= 0 ? teachMove(fenOf(live.moves.slice(0, lastIdx)).fen(), live.moves[lastIdx], live.userColor, b.notes[lastIdx]) : null;
  const d = b.deviated;
  return (
    <Card>
      <div className="label">Opening line</div>
      <div className="font-semibold text-sm">{b.name}</div>
      {inLine && n < b.uci.length && <p className="mt-1 text-xs text-ink-400">Book move {n + 1} of {b.uci.length}{(n % 2 === 0) === (live.userColor === 'w') ? ': your turn, play the line from memory.' : ''}</p>}
      {inLine && n >= b.uci.length && <p className="mt-1 text-sm text-good">Line complete. From here it's a real game: use the plans you learned.</p>}
      {teach && <p className="mt-2 text-sm text-ink-200"><b>{teach.san}</b> {teach.mine ? '(you)' : '(them)'}: <Explained text={teach.text} /></p>}
      {d && (
        <div className="mt-2 text-sm">
          <p className="text-miss">You left the line on move {Math.floor(d.ply / 2) + 1}: you played <b>{sanAt(live.moves, d.ply, d.played)}</b>, the book move is <b>{sanAt(live.moves, d.ply, d.book)}</b>. The game goes on; the review will look at it too.</p>
          {why?.ply === d.ply ? <WhyBetter c={why.c} className="mt-2" /> : <button className="btn btn-sm mt-2" disabled={whyBusy} onClick={onWhy}>{whyBusy ? 'Comparing…' : 'Why is the book move better?'}</button>}
        </div>
      )}
    </Card>
  );
}
function sanAt(moves: string[], ply: number, uci: string) {
  const c = fenOf(moves.slice(0, ply));
  return tryMove(c, uci)?.san ?? uci;
}
