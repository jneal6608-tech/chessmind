// Skill ratings: one Elo-style number per part of your game (tactics,
// defence, calculation, strategy, openings, endgames, conversion, time,
// vision) and per specific thing inside them (each opening and opening line
// you play, each endgame type, each tactical pattern).
//
// How a rating is built:
//  * Anchor: your real rating (Chess.com for the time class you play most),
//    or ChessMind's estimate when there is none.
//  * Games: the accuracy of your moves in that kind of position, turned into a
//    performance number and compared with your overall performance. Positions
//    differ in how hard they are (tactical positions are harder to play
//    accurately than quiet ones), so each kind has a baseline offset.
//  * Results: for openings, your score against the opponents' ratings.
//  * Training: puzzles and drills on the matching themes, Elo-rated.
//  * Small samples are pulled toward the anchor and shown with a wide ±.
import type { GameRecord, MoveAnalysis } from './types';
import type { Attempt } from '../store/db';
import { accuracyToElo, resultPerformance, shrink, expectedScore } from './ratingModel';
import { gameAccuracy } from './review';
import { endgameKind, familyLabel } from './endgames';
import { winPct } from '../engine/uci';
import { scoreFor } from './strength';
import { openingFamily } from '../openings/identify';
import { themeRatings } from '../training/srs';
import { THEME_LABEL } from '../training/themes';
import { initiative } from './boardmap';

export type SkillGroup = 'core' | 'opening' | 'line' | 'endgame' | 'motif';
export interface Evidence { gameId: string; ply: number; note: string; cls: string }
export interface SkillRating {
  key: string;
  label: string;
  group: SkillGroup;
  rating: number | null;
  /** ± uncertainty */
  deviation: number;
  /** How many moves / games / attempts the rating rests on. */
  samples: number;
  sampleUnit: string;
  accuracy?: number;
  /** Rating change: last 10 games vs before (null = not enough data). */
  trend: number | null;
  detail: string;
  evidence: Evidence[];
  train?: { label: string; path: string };
  color?: 'w' | 'b';
  score?: number;
  games?: number;
}
export interface Anchor { rating: number; source: string; pool?: string }
export interface SkillReport {
  anchor: Anchor;
  overallAccuracy: number | null;
  core: SkillRating[];
  openings: SkillRating[];
  lines: SkillRating[];
  endgames: SkillRating[];
  motifs: SkillRating[];
  weakest: SkillRating[];
  strongest: SkillRating[];
}

const WIN_MOTIFS = ['fork', 'pin', 'skewer', 'discovered', 'capture_hanging', 'winning_capture', 'mate', 'back_rank_mate', 'promotion'] as const;
const MOTIF_LABEL: Record<string, string> = { fork: 'Forks', pin: 'Pins', skewer: 'Skewers', discovered: 'Discovered attacks', capture_hanging: 'Taking free material', winning_capture: 'Winning exchanges', mate: 'Checkmates', back_rank_mate: 'Back-rank mates', promotion: 'Promotion tactics' };
const MOTIF_THEME: Record<string, string> = { fork: 'fork', pin: 'pin', skewer: 'skewer', discovered: 'discovered', capture_hanging: 'capture_hanging', winning_capture: 'winning_capture', mate: 'mate_in_2', back_rank_mate: 'back_rank', promotion: 'promotion' };

const mover = (m: MoveAnalysis) => (m.color === 'w' ? 1 : -1);
const before = (m: MoveAnalysis) => m.evalBefore * mover(m);
const found = (m: MoveAnalysis) => m.cls === 'best' || m.cls === 'great' || m.cls === 'brilliant' || m.cls === 'excellent' || m.winLoss < 3;
const isErr = (m: MoveAnalysis) => m.cls === 'blunder' || m.cls === 'mistake' || m.cls === 'miss' || m.cls === 'inaccuracy';
const gap = (m: MoveAnalysis) => (m.bestCp !== undefined && m.secondCp !== undefined ? winPct(m.bestCp) - winPct(m.secondCp) : 0);
const forcing = (san?: string) => !!san && (san.includes('x') || san.includes('+'));

/** Which kinds of position a move belongs to (a move can count for several). */
export function facetsOf(m: MoveAnalysis): string[] {
  const f: string[] = [m.phase];
  const wb = winPct(before(m));
  const tacticalChance = m.motifsBest.some((x) => (WIN_MOTIFS as readonly string[]).includes(x.kind)) && wb < 95;
  if (tacticalChance || (gap(m) >= 15 && (m.bestCp ?? 0) >= 150 && wb < 90)) f.push('tactics');
  const ini = initiative(m);
  if (m.threatUci || before(m) <= -150 || ini.side === 'defence') f.push('defense');
  if (ini.side === 'attack') f.push('attack');
  const longForcing = m.bestLine.slice(0, 3).filter(forcing).length >= 2;
  if ((gap(m) >= 12 && wb > 10 && wb < 90) || (longForcing && wb < 92)) f.push('calculation');
  if (m.phase === 'middlegame' && !m.motifsBest.length && !forcing(m.bestSan) && gap(m) < 8 && !m.threatUci) f.push('strategy');
  if (wb >= 80 && wb < 99.5) f.push('conversion');
  return f;
}
/** Baseline: how much less accurate (in accuracy points) an equal player is in this kind of position than overall. */
const OFFSET: Record<string, number> = { attack: -6, opening: 4, middlegame: -1, endgame: 2, tactics: -12, defense: -7, calculation: -12, strategy: 3, conversion: 5, time: 0 };

interface CoreDef { key: string; label: string; train: { label: string; path: string }; blurb: string }
const CORE: CoreDef[] = [
  { key: 'tactics', label: 'Tactics', blurb: 'Finding the winning blow when it is there: forks, pins, free pieces, mates.', train: { label: 'Rated puzzles', path: 'puzzles/rated' } },
  { key: 'attack', label: 'Attack', blurb: 'Pressing when you have the initiative: going after the king, keeping the pressure on.', train: { label: 'Finish the attack', path: 'train/finish' } },
  { key: 'calculation', label: 'Calculation', blurb: 'Seeing a forcing line to the end in sharp, only-move positions.', train: { label: 'Visualise the line', path: 'train/visualize' } },
  { key: 'defense', label: 'Defence', blurb: 'Spotting what your opponent threatens and holding worse positions.', train: { label: 'Spot the threat', path: 'training/session/tactics/defense' } },
  { key: 'strategy', label: 'Strategy', blurb: 'Quiet middlegame moves: plans, piece placement, pawn structure.', train: { label: 'Strategy lessons', path: 'learn/cat/Strategy' } },
  { key: 'opening', label: 'Openings', blurb: 'The first moves: development, centre, and getting a playable middlegame.', train: { label: 'Your openings', path: 'openings' } },
  { key: 'middlegame', label: 'Middlegame', blurb: 'Everything between the opening and the endgame.', train: { label: 'Mixed puzzles', path: 'puzzles/rated' } },
  { key: 'endgame', label: 'Endgames', blurb: 'Technique with few pieces: king activity, passed pawns, theory positions.', train: { label: 'Endgame drills', path: 'train/endgames' } },
  { key: 'conversion', label: 'Converting wins', blurb: 'Turning a winning position into a win without letting it slip.', train: { label: 'Convert the win', path: 'training/session/weakness/conversion' } },
  { key: 'time', label: 'Time management', blurb: 'Playing well with little time on the clock and not rushing critical moves.', train: { label: 'Lesson: use your time', path: 'learn/for/moving_fast' } },
  { key: 'imagination', label: 'Imagination', blurb: 'Seeing the unusual: sacrifices, quiet killers, hidden resources, the plan behind a position.', train: { label: 'Imagination drills', path: 'train/imagination' } },
  { key: 'vision', label: 'Board vision', blurb: 'Seeing the whole board: squares, loose pieces, checks, and remembering positions.', train: { label: 'Vision drills', path: 'train/vision' } },
];
export const CORE_KEYS = CORE.map((c) => c.key);

function trainingThemes(key: string): string[] {
  switch (key) {
    case 'tactics': return ['fork', 'pin', 'skewer', 'discovered', 'capture_hanging', 'winning_capture', 'mate_in_1', 'mate_in_2', 'mate_in_3', 'back_rank', 'advantage', 'promotion', 'trapped', 'remove_defender', 'deflection', 'attraction', 'intermezzo', 'xray', 'interference', 'clearance', 'double_check', 'smothered'];
    case 'defense': return ['defense', 'mating_threat', 'img_hidden'];
    case 'attack': return ['mating_threat', 'mate_in_2', 'mate_in_3', 'mate_long', 'king_attack', 'sacrifice', 'smothered', 'img_sac'];
    case 'imagination': return ['img_brilliant', 'img_storm', 'img_prophylaxis', 'img_target', 'img_hidden', 'img_sac', 'img_dream', 'eg_tactic'];
    case 'calculation': return ['mate_in_3', 'calc_visualize', 'calc_count', 'think'];
    case 'endgame': return ['eg_pawn', 'eg_opposition', 'eg_rook', 'eg_minor', 'eg_queen', 'eg_conversion', 'eg_draw', 'eg_mate', 'eg_tactic'];
    case 'conversion': return ['eg_conversion'];
    case 'strategy': return ['positional', 'guess_master'];
    case 'opening': return ['opening', 'guess_master'];
    case 'vision': return ['vis_coords', 'vis_memory', 'vis_scan', 'vis_knight', 'vis_checks'];
    default: return [];
  }
}

/** Your real rating to anchor everything to. */
export function pickAnchor(games: GameRecord[], fallback: number, pool: string = 'auto', siteRatings?: Record<string, number | undefined>): Anchor {
  const rated = games.filter((g) => g.userElo && g.timeClass && g.timeClass !== 'daily').sort((a, b) => a.date - b.date);
  let p = pool;
  if (p === 'auto') {
    const counts: Record<string, number> = {};
    for (const g of rated.slice(-60)) counts[g.timeClass!] = (counts[g.timeClass!] ?? 0) + 1;
    p = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  }
  const fromSite = p ? siteRatings?.[p] : undefined;
  const last = rated.filter((g) => g.timeClass === p).pop();
  if (fromSite) return { rating: fromSite, source: `Chess.com ${p}`, pool: p };
  if (last) return { rating: last.userElo!, source: `${last.site === 'chesscom' ? 'Chess.com' : 'rated'} ${p}`, pool: p };
  const anyRated = games.filter((g) => g.userElo).sort((a, b) => a.date - b.date).pop();
  if (anyRated) return { rating: anyRated.userElo!, source: 'your latest rated game' };
  return { rating: fallback, source: 'ChessMind estimate' };
}

interface Bucket { moves: MoveAnalysis[]; gameIds: string[]; recent: MoveAnalysis[]; earlier: MoveAnalysis[] }
const newBucket = (): Bucket => ({ moves: [], gameIds: [], recent: [], earlier: [] });

function accOf(ms: MoveAnalysis[]) { return ms.length ? gameAccuracy(ms.map((m) => m.accuracy)) : null; }

/** Rating from move accuracy relative to your overall level. */
function fromMoves(ms: MoveAnalysis[], offset: number, overallPerf: number, anchor: number, n0 = 30) {
  const acc = accOf(ms);
  if (acc === null) return null;
  const perf = accuracyToElo(Math.min(99.5, acc - offset));
  // Accuracy differences between kinds of position overstate rating gaps, so
  // the difference is damped and capped before it is added to your level.
  const diff = Math.max(-400, Math.min(400, (perf - overallPerf) * 0.6));
  return { rating: Math.round(shrink(anchor + diff, anchor, ms.length, n0)), acc };
}
function trend(b: Bucket, offset: number) {
  if (b.recent.length < 12 || b.earlier.length < 12) return null;
  const r = accOf(b.recent)!, e = accOf(b.earlier)!;
  const d = accuracyToElo(Math.min(99.5, r - offset)) - accuracyToElo(Math.min(99.5, e - offset));
  return Math.max(-150, Math.min(150, Math.round(shrink(d * 0.5, 0, Math.min(b.recent.length, b.earlier.length), 40))));
}
/** Combine a games-based rating with a training rating, weighted by evidence. */
function blend(game: { rating: number; n: number } | null, train: { rating: number; n: number } | null): { rating: number; dev: number } | null {
  const wg = game ? Math.min(1, game.n / 60) : 0, wt = train ? Math.min(1, train.n / 25) * 0.8 : 0;
  if (!wg && !wt) return null;
  const rating = Math.round(((game?.rating ?? 0) * wg + (train?.rating ?? 0) * wt) / (wg + wt));
  const dev = Math.round(Math.max(45, 350 / Math.sqrt(1 + (game?.n ?? 0) / 8 + (train?.n ?? 0) / 3)));
  return { rating, dev };
}
function trainRating(attempts: Attempt[], themes: string[], anchor: number): { rating: number; n: number } | null {
  const set = new Set(themes);
  const at = attempts.filter((a) => set.has(a.theme)).sort((a, b) => a.date - b.date);
  if (at.length < 3) return null;
  let r = anchor;
  at.forEach((a, i) => { r += (i < 10 ? 40 : 20) * ((a.success ? (a.hints ? 0.5 : 1) : 0) - expectedScore(r, a.rating)); });
  return { rating: Math.round(r), n: at.length };
}

const moveNo = (m: MoveAnalysis) => `${Math.floor(m.ply / 2) + 1}${m.color === 'w' ? '.' : '...'}${m.san}`;
function worstEvidence(ms: MoveAnalysis[], gameOf: Map<MoveAnalysis, string>, n = 4): Evidence[] {
  return ms.filter(isErr).sort((a, b) => b.winLoss - a.winLoss).slice(0, n)
    .map((m) => ({ gameId: gameOf.get(m)!, ply: m.ply, cls: m.cls, note: `${moveNo(m)} (best ${m.bestSan})${m.tags[0] ? ': ' + m.tags[0].why : ''}` }));
}

export function computeSkills(gamesIn: GameRecord[], attempts: Attempt[], anchor: Anchor): SkillReport {
  const games = gamesIn.filter((g) => g.analysis).sort((a, b) => a.date - b.date);
  const recentIds = new Set(games.slice(-10).map((g) => g.id));
  const gameOf = new Map<MoveAnalysis, string>();
  const all: MoveAnalysis[] = [];
  const buckets: Record<string, Bucket> = {};
  const eg: Record<string, Bucket & { label: string; family: string }> = {};
  const time = newBucket();
  const add = (b: Bucket, m: MoveAnalysis, g: GameRecord) => { b.moves.push(m); if (!b.gameIds.includes(g.id)) b.gameIds.push(g.id); (recentIds.has(g.id) ? b.recent : b.earlier).push(m); };
  const motifStats: Record<string, { n: number; found: number; ev: Evidence[] }> = {};
  let timeouts = 0, timedGames = 0;
  for (const g of games) {
    const base = g.timeControl && /^\d+/.test(g.timeControl) ? Number(g.timeControl.split('+')[0]) * 1000 : 0;
    if (g.clocks) timedGames++;
    if (/time/i.test(g.termination) && scoreFor(g) === 0) timeouts++;
    for (const m of g.analysis!.moves) {
      if (m.color !== g.userColor || m.cls === 'forced') continue;
      gameOf.set(m, g.id);
      all.push(m);
      for (const f of facetsOf(m)) add(buckets[f] ??= newBucket(), m, g);
      if (m.phase === 'endgame') {
        const k = endgameKind(m.fenBefore);
        if (k) add(eg[k.id] ??= { ...newBucket(), label: k.label, family: k.family }, m, g);
      }
      // Clock before this move = what was left after your previous move.
      const clockBefore = m.ply >= 2 ? g.clocks?.[m.ply - 2] : undefined;
      if (base && clockBefore !== undefined && clockBefore < Math.max(30000, base * 0.12)) add(time, m, g);
      const kinds = new Set(m.motifsBest.map((x) => x.kind).filter((k) => (WIN_MOTIFS as readonly string[]).includes(k)));
      for (const k of kinds) {
        const s = motifStats[k] ??= { n: 0, found: 0, ev: [] };
        s.n++;
        if (found(m)) s.found++;
        else if (s.ev.length < 4) s.ev.push({ gameId: g.id, ply: m.ply, cls: m.cls, note: `${moveNo(m)}: missed ${m.bestSan} (${m.motifsBest.find((x) => x.kind === k)?.text ?? k})` });
      }
    }
  }
  const overallAccuracy = accOf(all);
  const overallPerf = overallAccuracy === null ? anchor.rating : accuracyToElo(overallAccuracy);
  const A = anchor.rating;

  // ---- core skills
  const core: SkillRating[] = CORE.map((d) => {
    let game: { rating: number; n: number; acc?: number } | null = null;
    let detail = d.blurb;
    let tr: number | null = null;
    let ev: Evidence[] = [];
    let samples = 0, unit = 'moves';
    if (d.key === 'time') {
      if (time.moves.length >= 8) {
        const r = fromMoves(time.moves, 0, overallPerf, A, 25)!;
        const penalty = timedGames ? Math.min(250, Math.round((timeouts / timedGames) * 800)) : 0;
        game = { rating: r.rating - penalty, n: time.moves.length, acc: r.acc };
        detail = `${time.moves.length} moves played in time trouble (accuracy ${r.acc.toFixed(0)}% vs ${overallAccuracy?.toFixed(0)}% overall)${timeouts ? `; ${timeouts} game${timeouts === 1 ? '' : 's'} lost on time` : ''}.`;
        ev = worstEvidence(time.moves, gameOf);
      } else if (timedGames) detail = `You rarely get into time trouble (${time.moves.length} moves under pressure in ${timedGames} games).${timeouts ? ` But ${timeouts} game${timeouts === 1 ? ' was' : 's were'} lost on time.` : ''}`;
      samples = time.moves.length;
    } else if (d.key !== 'vision' && d.key !== 'imagination') {
      const b = buckets[d.key];
      if (b && b.moves.length >= 5) {
        const r = fromMoves(b.moves, OFFSET[d.key] ?? 0, overallPerf, A)!;
        game = { rating: r.rating, n: b.moves.length, acc: r.acc };
        tr = trend(b, OFFSET[d.key] ?? 0);
        ev = worstEvidence(b.moves, gameOf);
        const errs = b.moves.filter((m) => m.cls === 'blunder' || m.cls === 'mistake' || m.cls === 'miss').length;
        detail = `${d.blurb} ${b.moves.length} moves in ${b.gameIds.length} games, accuracy ${r.acc.toFixed(0)}%, ${errs} serious error${errs === 1 ? '' : 's'}.`;
        if (d.key === 'conversion') {
          const winning = games.filter((g) => g.analysis!.moves.some((m) => m.color === g.userColor && m.evalAfter * mover(m) >= 300));
          const won = winning.filter((g) => scoreFor(g) === 1).length;
          if (winning.length >= 2) {
            const rate = won / winning.length;
            game.rating = Math.round(game.rating + (rate - 0.8) * 300);
            detail += ` You won ${won} of ${winning.length} games where you were clearly winning.`;
          }
        }
      }
      samples = b?.moves.length ?? 0;
    }
    const t = trainRating(attempts, trainingThemes(d.key), A);
    if (t) { detail += ` Training: ${t.n} exercises.`; }
    if (d.key === 'vision' || d.key === 'imagination') {
      samples = t?.n ?? 0; unit = 'drills';
      if (d.key === 'imagination') {
        // Brilliant and great moves you found in games are imagination at work.
        const bril = all.filter((m) => m.cls === 'brilliant' || m.cls === 'great').length;
        if (bril) detail = `${d.blurb} In your games: ${bril} great or brilliant move${bril === 1 ? '' : 's'}.`;
      }
      if (!t) detail = `${detail} Measured by the ${d.key} drills: do a few to get a rating.`;
    }
    const r = blend(game, t);
    return { key: d.key, label: d.label, group: 'core', rating: r?.rating ?? null, deviation: r?.dev ?? 350, samples: samples + (d.key === 'vision' || d.key === 'imagination' ? 0 : t?.n ?? 0), sampleUnit: d.key === 'vision' || d.key === 'imagination' ? 'drills' : t ? 'moves + exercises' : unit,
      accuracy: game?.acc, trend: tr, detail, evidence: ev, train: d.train };
  });

  // ---- openings and lines (results + opening accuracy)
  type Agg = { games: GameRecord[]; color: 'w' | 'b'; name: string };
  const fam: Record<string, Agg> = {}, line: Record<string, Agg> = {};
  for (const g of games) {
    if (!g.opening) continue;
    const f = openingFamily(g.opening.name);
    (fam[g.userColor + '|' + f] ??= { games: [], color: g.userColor, name: f }).games.push(g);
    (line[g.userColor + '|' + g.opening.name] ??= { games: [], color: g.userColor, name: g.opening.name }).games.push(g);
  }
  const openingRating = (key: string, a: Agg, group: 'opening' | 'line'): SkillRating => {
    const gs = a.games;
    const res = gs.filter((g) => g.opponent.elo && scoreFor(g) !== null).map((g) => ({ score: scoreFor(g)!, opp: g.opponent.elo! }));
    const perfRes = resultPerformance(res);
    const ms = gs.flatMap((g) => g.analysis!.moves.filter((m) => m.color === g.userColor && m.phase === 'opening' && m.cls !== 'forced'));
    const accR = ms.length >= 4 ? fromMoves(ms, OFFSET.opening, overallPerf, A, 20) : null;
    const leave = gs.map((g) => { const m = g.analysis!.moves.find((x) => x.ply >= 23) ?? g.analysis!.moves[g.analysis!.moves.length - 1]; return m ? Math.max(-500, Math.min(500, m.evalAfter * (g.userColor === 'w' ? 1 : -1))) : 0; });
    const avgLeave = leave.reduce((x, y) => x + y, 0) / Math.max(1, leave.length);
    const score = gs.reduce((s, g) => s + (scoreFor(g) ?? 0.5), 0) / gs.length;
    // Results say the most, accuracy and the eval out of the opening add detail.
    let raw = perfRes !== null ? perfRes * 0.55 + (accR?.rating ?? A) * 0.3 + (A + avgLeave * 0.6) * 0.15 : (accR?.rating ?? A) * 0.75 + (A + avgLeave * 0.6) * 0.25;
    raw = Math.max(A - 600, Math.min(A + 600, raw));
    const rating = Math.round(shrink(raw, A, gs.length, 4));
    const losses = gs.filter((g) => scoreFor(g) === 0).length, wins = gs.filter((g) => scoreFor(g) === 1).length;
    return { key, label: a.name, group, color: a.color, rating, deviation: Math.round(Math.max(60, 300 / Math.sqrt(gs.length))), samples: gs.length, sampleUnit: 'games', games: gs.length, score,
      accuracy: accR?.acc, trend: null, evidence: worstEvidence(ms, gameOf, 3),
      detail: `${gs.length} game${gs.length === 1 ? '' : 's'} as ${a.color === 'w' ? 'White' : 'Black'}: +${wins} =${gs.length - wins - losses} -${losses} (${Math.round(score * 100)}%)${perfRes !== null ? `, performance ${perfRes}` : ''}. Out of the opening (move 12) you are on average ${avgLeave >= 0 ? '+' : ''}${(avgLeave / 100).toFixed(1)}.`,
      train: { label: 'Open in Openings', path: 'openings/mine' } };
  };
  const openings = Object.entries(fam).map(([k, a]) => openingRating('of:' + k, a, 'opening')).sort((a, b) => b.samples - a.samples);
  const lines = Object.entries(line).filter(([, a]) => a.games.length >= 1).map(([k, a]) => openingRating('ol:' + k, a, 'line')).sort((a, b) => b.samples - a.samples);

  // ---- endgame types
  const egTrain = (family: string) => ({ pawn: ['eg_pawn', 'eg_opposition'], rook: ['eg_rook'], minor: ['eg_minor'], queen: ['eg_queen'], mates: ['eg_mate'], mixed: ['eg_conversion'] } as Record<string, string[]>)[family] ?? [];
  const endgames: SkillRating[] = Object.entries(eg).map(([id, b]) => {
    const r = fromMoves(b.moves, OFFSET.endgame, overallPerf, A, 20)!;
    const t = trainRating(attempts, egTrain(b.family), A);
    const bl = blend({ rating: r.rating, n: b.moves.length }, t)!;
    const errs = b.moves.filter((m) => m.cls === 'blunder' || m.cls === 'mistake' || m.cls === 'miss').length;
    return { key: 'eg:' + id, label: b.label, group: 'endgame' as const, rating: bl.rating, deviation: bl.dev, samples: b.moves.length, sampleUnit: 'moves', accuracy: r.acc, trend: trend(b, OFFSET.endgame),
      detail: `${familyLabel(b.family)}. ${b.moves.length} moves in ${b.gameIds.length} game${b.gameIds.length === 1 ? '' : 's'}, accuracy ${r.acc.toFixed(0)}%, ${errs} serious error${errs === 1 ? '' : 's'}.`,
      evidence: worstEvidence(b.moves, gameOf), train: { label: 'Endgame drills', path: 'train/endgames' } };
  }).sort((a, b) => b.samples - a.samples);

  // ---- tactical patterns: how often you find them in your games + puzzles on them
  const tr = themeRatings(attempts, A);
  const motifs: SkillRating[] = (WIN_MOTIFS as readonly string[]).map((k) => {
    const s = motifStats[k];
    const theme = MOTIF_THEME[k];
    const nTrain = attempts.filter((a) => a.theme === theme).length;
    let game: { rating: number; n: number } | null = null;
    if (s && s.n) {
      const p = (s.found + 1) / (s.n + 2);
      game = { rating: Math.round(A + 400 * Math.log10(p / (1 - p))), n: s.n * 4 };
    }
    const t = nTrain >= 3 ? { rating: tr[theme], n: nTrain } : null;
    const bl = blend(game, t);
    return { key: 'mt:' + k, label: MOTIF_LABEL[k], group: 'motif' as const, rating: bl?.rating ?? null, deviation: bl?.dev ?? 350, samples: (s?.n ?? 0) + nTrain, sampleUnit: 'chances + puzzles', trend: null,
      detail: s?.n ? `In your games you found ${s.found} of ${s.n} chances.${nTrain ? ` ${nTrain} puzzles on ${THEME_LABEL[theme] ?? theme}.` : ''}` : nTrain ? `${nTrain} puzzles on ${THEME_LABEL[theme] ?? theme}.` : 'No chances of this kind in your analysed games yet.',
      evidence: s?.ev ?? [], train: { label: `${THEME_LABEL[theme] ?? theme} puzzles`, path: `training/session/tactics/${theme}` } };
  }).filter((x) => x.samples > 0);

  const confident = [...core, ...endgames.filter((e) => e.samples >= 15), ...motifs.filter((m) => m.samples >= 4), ...openings.filter((o) => o.samples >= 3)]
    .filter((x) => x.rating !== null && x.key !== 'middlegame');
  const sorted = confident.slice().sort((a, b) => a.rating! - b.rating!);
  return { anchor, overallAccuracy, core, openings, lines, endgames, motifs, weakest: sorted.slice(0, 4), strongest: sorted.slice(-3).reverse() };
}
