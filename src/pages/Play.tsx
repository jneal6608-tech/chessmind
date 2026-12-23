// PLAY: games against Stockfish-powered opponents. Finished games are saved
// and analysed automatically; an unfinished game survives a page reload.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Color } from 'chess.js';
import { Board } from '../ui/Board';
import { MoveList } from '../ui/MoveList';
import { Page, Panel, BoardLayout, PlayerBar, Modal, Spinner } from '../ui/common';
import { Stepper } from '../ui/Stepper';
import { Icon, type IconName } from '../ui/Icon';
import { BotFace } from '../ui/BotFace';
import { ClassMark } from '../ui/ClassMark';
import { CoachSays, CoachAvatar, type Mood } from '../ui/Coach';
import { SetupScreen, TCS, DEFAULT_SETUP, type Setup } from './play/Setup';
import { LEVELS, PERSONALITIES, chooseMove, levelById, recommendLevel } from '../engine/opponent';
import { playEngine } from '../engine/browser';
import { EngineCancelled } from '../engine/uci';
import { games, kv } from '../store/db';
import { useAppData } from '../services/data';
import { analyzeSoon, setAnalysisPaused } from '../services/analysisQueue';
import { playSound } from '../services/sound';
import { tryMove, uid, opp, sanOf } from '../chess/util';
import { ideaShort, type Comment } from '../coach/brief';
import { whyBetter } from '../coach/better';
import { identifyOpening } from '../openings/identify';
import { scoreFor } from '../analysis/strength';
import { go } from '../services/router';
import { findBookLine, type BookLine } from '../openings/lines';
import { teachMove } from '../openings/teachLine';
import { analyzeCandidates, compareMoves, type Comparison } from '../coach/compare';
import { coachEngine } from '../engine/browser';
import { WhyBetter } from '../ui/WhyBetter';
import { Explained } from '../ui/Explained';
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
  feedback?: { ply: number; cls: MoveClass; san: string; said: Comment } | null;
  /** Opening-line practice: the bot plays these moves while you stay in the line. */
  book?: { lineId: string; name: string; uci: string[]; notes: Record<number, string>; deviated?: { ply: number; book: string; played: string } };
}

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
  const autoStart = route[4] === 'start';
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

  // Picked in the Nemesis tab: start straight away.
  const started = useRef(false);
  useEffect(() => { if (loaded && autoStart && bookLine && !started.current) { started.current = true; start(); } });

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
      const can = { headline: `${mv.san} is ${/^[aeiou]/.test(cls) ? 'an' : 'a'} ${cls}.`, mood: 'concerned' as Mood };
      let said: Comment;
      if (['blunder', 'mistake', 'inaccuracy', 'good'].includes(cls) && !bestPlayed) {
        // Say why without naming the better move, so there is something left to find.
        const t = whyBetter(fenBefore, { uci: best.pv[0], san: sanOf(fenBefore, best.pv[0]), cp: Math.max(bestCp, mine), pv: best.pv }, { uci, san: mv.san, cp: mine, pv: [uci, ...(a?.lines[0]?.pv ?? [])] });
        said = cls === 'good' ? { headline: `${mv.san} is good, but there is a better move.`, body: t.tease, mood: 'neutral', tone: cls } : { ...can, body: t.tease, tone: cls };
      } else said = { headline: cls === 'great' ? `${mv.san} is a great move!` : cls === 'book' ? `${mv.san} is a book move.` : cls === 'forced' ? `${mv.san} is forced.` : `${mv.san} is ${cls}.`, body: cls === 'forced' ? 'It is the only legal move.' : ideaShort(fenBefore, uci, true), mood: 'happy', tone: cls };
      setLive((l) => (l && l.id === id && l.moves.length > ply ? { ...l, feedback: { ply, cls, san: mv.san, said } } : l));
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
      else setHintMsg(engineView > 30 ? 'No draw: I think I am better.' : live.moves.length < 40 ? 'Too early for a draw. Ask me again after move 20.' : 'No draw. Let us play on.');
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

  if (!loaded || (!live && bookLine && autoStart && !started.current)) return <Page title="Play"><Spinner /></Page>;
  if (!live) return (
    <SetupScreen data={data} setup={setup} setSetup={setSetup} rec={rec} line={bookLine && { ...bookLine, fen: fenOf(bookLine.uci).fen() }}
      from={fromFen ? { fen: decodeURIComponent(fromFen), elo: fromElo, color: fromColor } : undefined} holes={coachData?.holes ?? []} startTab={route[0] === 'nemesis' ? 'nemesis' : 'bots'} onStart={start} />
  );

  const nemesis = !!live.book?.lineId.startsWith('moves-');
  const clock = (c: Color) => {
    if (!live.clock) return null;
    const ms = remaining(c), active = !live.over && turn === c;
    return <span className={`rounded px-3 py-1 text-lg font-extrabold tabular-nums ${active ? (ms < 30000 ? 'bg-[#e02828] text-white' : 'bg-white text-[#262421]') : 'bg-ink-700 text-ink-300'}`}>{fmtClock(ms)}</span>;
  };
  const bar = (c: Color) => (c === live.userColor
    ? <PlayerBar name={`${data?.settings.playerName || 'You'}${data ? ` (${data.strength.rating})` : ''}`} avatar={<CoachAvatar size={34} mood="cool" />} right={clock(c)} />
    : <PlayerBar name={<>{nemesis ? 'Nemesis' : level.name} ({level.elo})</>} sub={thinking ? 'Thinking' : pers.name} avatar={<BotFace level={level.id} style={pers.id} nemesis={nemesis} size={36} />} right={clock(c)} />);
  const won = live.over && live.over.result !== '1/2-1/2' && (live.over.result === '1-0') === (live.userColor === 'w');
  const fb = live.feedback?.said ? live.feedback : null;
  const lastPly = sans.length - 1;
  const canRetry = live.setup.coach && !live.over && live.setup.takebacks && !!fb && ['blunder', 'mistake', 'inaccuracy', 'good'].includes(fb.cls) && !/ is good\.$/.test(fb.said.headline);
  const showThreat = () => { const t = biggestThreat(fen, live.userColor === 'w' ? 'b' : 'w'); setHint(t ? [{ from: t.uci.slice(0, 2), to: t.uci.slice(2, 4), color: 'red' }] : []); setHintMsg(t ? `Watch out for ${t.san}.` : 'No threat right now. Improve your worst piece.'); };
  const showHint = async () => { try { const r = await coachEngine.analyze(fen, { depth: 12 }); const u = r.lines[0]?.pv[0]; if (u) { setHint([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'green' }]); setHintMsg('Try the green arrow.'); setLive((l) => (l ? { ...l, takebacks: l.takebacks + 1 } : l)); } } catch { /* engine busy */ } };
  const mood: Mood = live.over ? (won ? 'cool' : live.over.result === '1/2-1/2' ? 'neutral' : 'concerned') : fb && ['blunder', 'mistake'].includes(fb.cls) ? 'concerned' : fb && ['best', 'great', 'brilliant'].includes(fb.cls) ? 'happy' : 'neutral';
  const says = live.over ? <><b className="block text-lg">{live.over.result === '1/2-1/2' ? 'Draw' : won ? 'You won!' : 'You lost'}</b>{live.over.reason}. {savedId ? 'Your review is being prepared.' : ''}</>
    : engineError ? engineError : hintMsg ? hintMsg
    : live.setup.coach && fb ? <span className="flex items-start gap-2"><ClassMark k={fb.cls} size={22} /><span><b className={`cls-${fb.cls}`}>{fb.said.headline}</b> {fb.said.body}</span></span>
    : userTurn ? (live.setup.coach ? 'Your move.' : 'Your move.') : 'Let me think.';
  return (
    <>
      <BoardLayout above={bar(top)} below={bar(bottom)}
        coach={live.setup.coach || live.over ? <CoachSays mood={mood} size={48}>{says}</CoachSays>
          : <div className="flex items-center gap-3"><BotFace level={level.id} style={pers.id} nemesis={nemesis} size={48} /><div className="coach-bubble relative flex-1 rounded-lg bg-white px-3.5 py-2.5 text-sm text-[#312e2b]">{says}</div></div>}
        board={<Board fen={shownFen} orientation={orientation} movable={userTurn && viewPly === null ? (live.userColor === 'w' ? 'white' : 'black') : 'none'}
          onMove={userMove} lastMove={last ? [last.slice(0, 2), last.slice(2, 4)] : undefined} blind={peek || live.over ? 0 : live.setup.blind}
          badge={fb && viewPly === null && live.moves[fb.ply] ? badgeFor(live.moves[fb.ply].slice(2, 4), fb.cls) : undefined}
          arrows={hint ? hint : undefined}
          theme={data?.settings.boardTheme} coords={data?.settings.showCoords} animation={data?.settings.animation} />}
        panel={
          <Panel title={live.book ? live.book.name : `Play ${level.name}`} icon={nemesis ? 'nemesis' : 'bot'}
            right={<button className="btn btn-sm btn-ghost" onClick={() => setFlipped((f) => !f)}>Flip</button>}
            actions={live.over ? <><button className="btn btn-primary flex-1" disabled={!savedId} onClick={() => savedId && go(`review/${savedId}`)}><Icon name="review" size={20} />Game Review</button><button className="btn" onClick={start}>Rematch</button></> : undefined}
            footer={<div className="space-y-2">
              <Stepper at={viewPly ?? lastPly} min={-1} max={lastPly} onGo={(n) => setViewPly(n >= lastPly ? null : n)} />
              {live.over ? <button className="btn w-full" onClick={() => { setLive(null); if (bookLine || fromFen) go('play'); }}>New bot</button> : <div className="flex gap-1.5">
                {live.setup.coach && <Tool icon="shield" label="Threat" off={!userTurn} onClick={showThreat} />}
                {live.setup.coach && <Tool icon="bulb" label="Hint" off={!userTurn} onClick={() => void showHint()} />}
                {live.setup.takebacks && <Tool icon="retry" label="Undo" off={live.moves.length < (live.userColor === 'w' ? 1 : 2)} onClick={takeback} />}
                <Tool label="Draw" text="½" off={live.moves.length < 2} onClick={offerDraw} />
                <Tool icon="flag" label="Resign" onClick={() => setConfirm(live.moves.length < 2 ? 'abandon' : 'resign')} />
              </div>}
            </div>}>
            <div className="space-y-3">
              {canRetry && <button className="btn btn-primary w-full" onClick={() => { takeback(); setTimeout(() => setHintMsg('Find a better move.'), 50); }}><Icon name="retry" size={18} />Retry this move</button>}
              {live.setup.blind && !live.over ? <button className="btn btn-sm" onPointerDown={() => setPeek(true)} onPointerUp={() => setPeek(false)} onPointerLeave={() => setPeek(false)}><Icon name="eye" size={18} />Hold to see the pieces</button> : null}
              {live.book && <BookPanel live={live} why={why} whyBusy={whyBusy} onWhy={explainDeviation} />}
              <div className="max-h-56 overflow-hidden rounded wide:max-h-none"><div className="h-40 wide:h-auto"><MoveList sans={sans} current={viewPly ?? lastPly} onSelect={(i) => setViewPly(i === lastPly ? null : i)} startPly={fenOf([], live.startFen).turn() === 'b' ? 1 : 0} /></div></div>
              {!live.over && <button className="btn btn-sm btn-ghost" onClick={() => setConfirm('abandon')}>Leave this game</button>}
              {live.takebacks > 0 && <p className="text-xs text-ink-300">Help used: {live.takebacks}</p>}
            </div>
          </Panel>
        } />
      <Modal open={confirm !== null} onClose={() => setConfirm(null)} title={confirm === 'resign' ? 'Resign this game?' : 'Leave this game?'}>
        <p className="text-sm text-ink-300">{confirm === 'resign' ? 'It is saved as a loss and reviewed.' : 'It will not be saved.'}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn" onClick={() => setConfirm(null)}>Keep playing</button>
          <button className="btn btn-primary" onClick={() => {
            const c = confirm; setConfirm(null);
            if (c === 'resign') finish(live, live.userColor === 'w' ? '0-1' : '1-0', `${data?.settings.playerName || 'You'} resigned`);
            else { token.current++; playEngine.cancelAll(); setThinking(false); setLive(null); }
          }}>{confirm === 'resign' ? 'Resign' : 'Leave'}</button>
        </div>
      </Modal>
    </>
  );
}
function Tool({ icon, text, label, off, onClick }: { icon?: IconName; text?: string; label: string; off?: boolean; onClick: () => void }) {
  return <button className="btn flex-1 flex-col !gap-0 !px-1 !py-1.5 text-xs" disabled={off} onClick={onClick}>{icon ? <Icon name={icon} size={22} /> : <span className="text-base font-extrabold leading-[22px]">{text}</span>}{label}</button>;
}

/** While playing a line: where you are in it, why the last book move was played, and where you left it. */
function BookPanel({ live, why, whyBusy, onWhy }: { live: Live; why: { ply: number; c: Comparison } | null; whyBusy: boolean; onWhy: () => void }) {
  const b = live.book!;
  const n = live.moves.length;
  const inLine = !b.deviated && n <= b.uci.length && b.uci.slice(0, n).join(' ') === live.moves.join(' ');
  const lastIdx = Math.min(n, b.uci.length) - 1;
  const teach = inLine && lastIdx >= 0 ? teachMove(fenOf(live.moves.slice(0, lastIdx)).fen(), live.moves[lastIdx], live.userColor, b.notes[lastIdx]) : null;
  const d = b.deviated;
  return (
    <div className="rounded-lg bg-ink-900 p-3">
      <h2 className="text-sm font-extrabold">Opening line</h2>
      {inLine && n < b.uci.length && <p className="mt-1 text-xs text-ink-300">Book move {n + 1} of {b.uci.length}{(n % 2 === 0) === (live.userColor === 'w') ? ': your turn, play the line from memory.' : ''}</p>}
      {inLine && n >= b.uci.length && <p className="mt-1 text-sm text-good">Line complete. Now it's a real game.</p>}
      {teach && <p className="mt-2 text-sm text-ink-200"><b>{teach.san}</b> {teach.mine ? '(you)' : '(them)'}: <Explained text={teach.text} /></p>}
      {d && (
        <div className="mt-2 text-sm">
          <p className="text-miss">You left the line on move {Math.floor(d.ply / 2) + 1}: you played <b>{sanAt(live.moves, d.ply, d.played)}</b>, the book move is <b>{sanAt(live.moves, d.ply, d.book)}</b>. </p>
          {why?.ply === d.ply ? <WhyBetter c={why.c} className="mt-2" /> : <button className="btn btn-sm mt-2" disabled={whyBusy} onClick={onWhy}>{whyBusy ? 'Comparing…' : 'Why the book move?'}</button>}
        </div>
      )}
    </div>
  );
}
function sanAt(moves: string[], ply: number, uci: string) {
  const c = fenOf(moves.slice(0, ply));
  return tryMove(c, uci)?.san ?? uci;
}
