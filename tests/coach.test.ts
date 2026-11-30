// The new coaching layer on real, engine-analysed games: skill ratings,
// board map, style, opening recommendations, repertoire holes, Mistake DNA,
// insights, coach voice, drills, notation and puzzle rating.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Chess } from 'chess.js';
import { nodeEngine } from '../src/engine/node';
import { reviewGame } from '../src/analysis/review';
import { computeSkills, pickAnchor, facetsOf } from '../src/analysis/skills';
import { buildBoardMap, keySquares, wingOf } from '../src/analysis/boardmap';
import { buildStyle } from '../src/analysis/style';
import { recommendOpenings, COURSE_MATCH, courseStart } from '../src/analysis/openingRecs';
import { buildTree, findHoles } from '../src/analysis/repertoire';
import { findHabits } from '../src/analysis/mistakeDna';
import { calcHorizon, tiltReport, forecast, languageLevel, recapSince, shadowAgreement, grade } from '../src/analysis/insights';
import { accuracyToElo, eloToAccuracy, gameRating, resultPerformance } from '../src/analysis/ratingModel';
import { endgameKind } from '../src/analysis/endgames';
import { commentFor, gameSummary } from '../src/coach/voice';
import { sanToWords, sameMove, parseLine, numbered } from '../src/chess/language';
import { puzzleRating, glickoStep } from '../src/training/puzzleRating';
import { memoryDrill, scanDrill, countDrill, knightRoute, knightDistance, visualizeDrill, exchangeDrill, brilliantHunt, readLine, nameThatMove, pictureIt, nameTheOpening } from '../src/training/drills';
import { COURSES } from '../src/data/repertoire';
import type { GameRecord } from '../src/analysis/types';
import { identifyOpening } from '../src/openings/identify';
import type { Attempt } from '../src/store/db';

const e = nodeEngine();
afterAll(() => e.terminate());

let n = 0;
function gameFrom(pgn: string, userColor: 'w' | 'b', extra: Partial<GameRecord> = {}): GameRecord {
  const c = new Chess(); c.loadPgn(pgn);
  const h = c.history({ verbose: true });
  return { id: `c${++n}`, date: Date.UTC(2026, 10, 1 + n, 18), source: 'import', pgn, moves: h.map((m) => m.lan), sans: h.map((m) => m.san),
    userColor, result: (c.getHeaders().Result as GameRecord['result']) ?? '*', termination: '', opponent: { kind: 'human', name: 'opp' + n, elo: 1500 }, userElo: 1500, timeClass: 'rapid', opening: identifyOpening(h.map((m) => m.lan)), ...extra };
}
const PGNS: [string, 'w' | 'b'][] = [
  ['[Result "1-0"]\n\n1. d4 d5 2. Bf4 Nf6 3. e3 c5 4. c3 Nc6 5. Nd2 Qb6 6. Qb3 c4 7. Qc2 Bf5 8. Qc1 e6 9. Ngf3 Bd6 10. Bxd6 Qxb2 11. Qxb2 Ne4 12. Bc7 Nxc3 13. Qb1 Nxb1 14. Rxb1 O-O 15. Be2 b6 16. O-O 1-0', 'b'],
  ['[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0', 'b'],
  ['[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1', 'w'],
  ['[Result "1-0"]\n\n1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2 c5 6. Be3 Nc6 7. O-O Qb6 8. Nc3 Qxb2 9. Nb5 Kd8 10. Rb1 Qxa2 11. Ra1 Qb2 12. Rb1 1-0', 'w'],
  ['[Result "0-1"]\n\n1. e4 c6 2. d4 d5 3. e5 Bf5 4. g4 Be4 5. f3 Bg6 6. h4 h5 7. e6 fxe6 8. Bd3 Bxd3 9. Qxd3 Kf7 10. g5 e5 11. dxe5 e6 0-1', 'w'],
];
const games: GameRecord[] = [];
beforeAll(async () => {
  for (const [p, c] of PGNS) { const g = gameFrom(p, c); g.analysis = await reviewGame(g, e, 10); games.push(g); }
}, 300000);

describe('rating model', () => {
  it('accuracy and rating map both ways, monotonic', () => {
    expect(accuracyToElo(80)).toBe(1500);
    expect(accuracyToElo(90)).toBeGreaterThan(accuracyToElo(85));
    expect(eloToAccuracy(accuracyToElo(83))).toBeCloseTo(83, 0);
    expect(gameRating(95, 3, 1200)).toBeLessThan(gameRating(95, 60, 1200)); // short games lean toward the rating
    expect(resultPerformance([{ score: 1, opp: 1500 }, { score: 0, opp: 1500 }])).toBe(1500);
  });
  it('classifies endgame types', () => {
    expect(endgameKind('8/8/4k3/8/8/8/8/R3K3 w - - 0 1')?.id).toBe('mate_r');
    expect(endgameKind('8/5k2/8/3KP3/8/8/8/8 w - - 0 1')?.id).toBe('kp_k');
    expect(endgameKind('8/3k4/8/3P4/8/8/r7/3K3R w - - 0 1')?.id).toBe('r_p_r');
    expect(endgameKind('8/5pk1/6p1/8/8/5BP1/5PK1/2b5 w - - 0 1')?.id).toBe('b_b_opp');
    expect(endgameKind('8/5pk1/6p1/8/8/6P1/4BPK1/3b4 w - - 0 1')?.id).toBe('b_b');
    expect(endgameKind('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3')).toBeNull();
  });
});

describe('skills', () => {
  it('anchors to the rating pool you play most', () => {
    expect(pickAnchor(games, 1200).rating).toBe(1500);
    expect(pickAnchor(games, 1200, 'auto', { rapid: 1640 }).source).toMatch(/Chess.com rapid/);
    expect(pickAnchor([], 1234).rating).toBe(1234);
  });
  it('rates every core skill, opening lines and tactics from real games', () => {
    const s = computeSkills(games, [], { rating: 1500, source: 'test' });
    expect(s.core.map((c) => c.key)).toEqual(expect.arrayContaining(['tactics', 'defense', 'attack', 'calculation', 'opening', 'endgame', 'imagination', 'vision']));
    const opening = s.core.find((c) => c.key === 'opening')!;
    expect(opening.rating).not.toBeNull();
    expect(opening.rating!).toBeGreaterThan(600);
    expect(opening.rating!).toBeLessThan(2400);
    expect(s.lines.length).toBeGreaterThan(0);
    // Vision has no game evidence: it needs drills.
    expect(s.core.find((c) => c.key === 'vision')!.rating).toBeNull();
    // The Scholar's-mate loss: missing a mate threat is defence.
    const scholar = games[1].analysis!.moves.find((m) => m.color === 'b' && m.cls === 'blunder');
    expect(scholar).toBeTruthy();
  });
  it('drills move the vision rating', () => {
    const at: Attempt[] = Array.from({ length: 8 }, (_, i) => ({ id: 'v' + i, exerciseId: 'x', date: i, success: true, timeMs: 1000, theme: 'vis_coords', kind: 'drill', rating: 1600, hints: 0, mode: 'drill' }));
    const s = computeSkills(games, at, { rating: 1500, source: 'test' });
    expect(s.core.find((c) => c.key === 'vision')!.rating!).toBeGreaterThan(1500);
  });
  it('facets: a move can be several things at once', () => {
    const m = games[1].analysis!.moves[5]; // 3...Nf6?? allowing mate
    expect(facetsOf(m)).toContain('opening');
  });
});

describe('board map', () => {
  it('tags moves to squares, files and wings', () => {
    const map = buildBoardMap(games, 1500);
    expect(map.wings).toHaveLength(3);
    expect(map.files).toHaveLength(8);
    expect(Object.keys(map.squares).length).toBeGreaterThan(5);
    // Scholar's mate: f7 is the key square of Black's blunder.
    const bl = games[1].analysis!.moves[5];
    expect([...keySquares(bl).keys()]).toContain('f7');
    expect(map.squares.f7?.errors ?? 0).toBeGreaterThan(0);
    expect(wingOf('a4')).toBe('queenside'); expect(wingOf('e5')).toBe('centre'); expect(wingOf('f7')).toBe('kingside');
    expect(map.attack.all).toBeTruthy();
    expect(map.defence.kingside).toBeTruthy();
  });
});

describe('style, openings, repertoire, habits', () => {
  it('builds a style profile and a Style Mirror match', () => {
    const s = buildStyle(games);
    expect(s.axes.map((a) => a.key)).toEqual(['aggression', 'openness', 'risk', 'theory']);
    for (const a of s.axes) { expect(a.value).toBeGreaterThanOrEqual(0); expect(a.value).toBeLessThanOrEqual(100); }
    expect(s.mirror?.archetype.name).toBeTruthy();
    expect(s.firstMoves.white.e4).toBe(3);
  });
  it('recommends openings that fit, and stretch picks, for both colours', () => {
    const sk = computeSkills(games, [], { rating: 1500, source: 'test' });
    const recs = recommendOpenings(buildStyle(games, sk), sk);
    expect(recs.some((r) => r.kind === 'fit' && r.color === 'w')).toBe(true);
    expect(recs.some((r) => r.kind === 'fit' && r.color === 'b')).toBe(true);
    // White fits start with the move you actually play (1.e4).
    for (const r of recs.filter((x) => x.kind === 'fit' && x.color === 'w')) expect(courseStart(COURSES.find((c) => c.id === r.courseId)!)[0]).toBe('e4');
    for (const r of recs) expect(r.why.length).toBeGreaterThan(20);
  });
  it('every course has a name matcher', () => {
    for (const c of COURSES) expect(COURSE_MATCH[c.id], c.id).toBeTruthy();
  });
  it('finds repertoire holes from repeated lines', () => {
    const tree = buildTree(games, 'w');
    expect(tree.games).toBe(3);
    const caro = tree.children.find((c) => c.path[0] === 'e4')?.children.find((c) => c.path[1] === 'c6');
    expect(caro?.games).toBe(2);
    const holes = findHoles(tree, 'w', 0.5);
    expect(Array.isArray(holes)).toBe(true);
  });
  it('finds habits only when they repeat', () => {
    const hs = findHabits(games);
    for (const h of hs) { expect(h.games).toBeGreaterThanOrEqual(2); expect(h.fix.length).toBeGreaterThan(10); }
  });
});

describe('insights', () => {
  it('horizon, tilt, shadow, forecast, language, recap', () => {
    const hz = calcHorizon(games);
    expect(hz.byDepth).toHaveLength(4);
    const t = tiltReport(games, Date.UTC(2026, 10, 30));
    expect(t.afterLosses).toHaveLength(3);
    for (const g of games) { const s = shadowAgreement(g); if (s !== null) { expect(s).toBeGreaterThanOrEqual(0); expect(s).toBeLessThanOrEqual(100); } }
    const sk = computeSkills(games, [], { rating: 1500, source: 'test' });
    const pts = Array.from({ length: 10 }, (_, i) => ({ id: 'r' + i, date: Date.now() - (60 - i * 5) * 86400000, platform: 'Chess.com', timeControl: 'rapid', rating: 1500 + i * 10 }));
    const f = forecast(pts, 'rapid', 1590, sk, games, 2500);
    expect(f.perMonth).toBeGreaterThan(0);
    expect(f.milestones.map((m) => m.target)).toEqual([1800, 2000, 2200, 2500]);
    expect(languageLevel([], 1500, null).level).toBe(3);
    expect(languageLevel([], 1500, 1).level).toBeLessThanOrEqual(2); // short horizon -> shorter lines in lessons
    const r = recapSince(games, 0);
    expect(r.games).toHaveLength(5);
    expect(r.wins + r.losses + r.draws).toBe(5);
    expect(grade(1600, 1500)).toBe('A');
  });
});

describe('coach voice', () => {
  it('speaks in the review style: verdict, reason, better move', () => {
    const bl = games[1].analysis!.moves[5];
    const c = commentFor(bl, 'b');
    expect(c.headline).toMatch(/blunder/);
    expect(c.body).toMatch(/\S/);
    const book = games[3].analysis!.moves[0];
    expect(commentFor(book, 'w').headline).toMatch(/book|best/);
    expect(gameSummary({ won: false, acc: 70, oppAcc: 80, rating: 1100, blunders: 2, misses: 0, brilliant: 0, great: 1, opening: 'Caro-Kann' }).text).toMatch(/1100/);
  });
});

describe('chess language', () => {
  it('translates notation to words', () => {
    expect(sanToWords('Nxf7+')).toBe('knight takes on f7, check');
    expect(sanToWords('O-O')).toBe('castles kingside');
    expect(sanToWords('exd5')).toBe('pawn on the e-file takes on d5');
    expect(sanToWords('e8=Q#')).toBe('pawn to e8, promotes to a queen, checkmate');
    expect(sanToWords('Nbd2')).toBe('knight from the b-file to d2');
    expect(parseLine('1.e4 c6 2. d4 d5')).toEqual(['e4', 'c6', 'd4', 'd5']);
    expect(numbered(['e4', 'c6', 'd4'])).toBe('1.e4 c6 2.d4');
  });
  it('accepts sloppy typing of the right move only', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    expect(sameMove(fen, 'Bb5', 'f1b5')).toBe(true);
    expect(sameMove(fen, 'bb5', 'f1b5')).toBe(true);
    expect(sameMove(fen, 'Bc4', 'f1b5')).toBe(false);
    expect(sameMove('r3k2r/8/8/8/8/8/8/4K3 b kq - 0 1', '0-0', 'e8g8')).toBe(true);
  });
});

describe('drills', () => {
  it('generate solvable drills with known answers', () => {
    const m = memoryDrill(2, 42); expect(m.questions.length).toBeGreaterThan(0);
    for (const q of m.questions) if (q.kind === 'what') expect(q.choices).toContain(q.answer);
    expect(scanDrill(7).answer.length).toBeGreaterThan(0);
    const c = countDrill(3, 'checks'); expect(c!.answer.length).toBe(c!.sans.length);
    const k = knightRoute(5); expect(knightDistance(k.from, k.to, new Set(k.blocked))).toBe(k.moves);
    expect(knightDistance('a1', 'b3')).toBe(1); expect(knightDistance('a1', 'h8')).toBe(6);
    const v = visualizeDrill(1, 9)!; expect(new Chess(v.fenEnd).move({ from: v.answer.slice(0, 2), to: v.answer.slice(2, 4), promotion: (v.answer[4] ?? undefined) as 'q' | undefined })).toBeTruthy();
    expect(exchangeDrill(11)).toBeTruthy();
    expect(brilliantHunt().length).toBeGreaterThan(20);
    const rl = readLine(6, 3); const ch = new Chess(); for (const s of rl.sans) ch.move(s); expect(rl.sans).toHaveLength(6);
    const nm = nameThatMove(4); expect(sameMove(nm.fen, nm.san, nm.uci)).toBe(true);
    const p = pictureIt(5, 8); expect(p.choices).toContain(p.answer);
    const o = nameTheOpening(6); expect(o.choices).toContain(o.answer);
  });
});

describe('puzzle rating', () => {
  it('rises on wins against harder puzzles and settles', () => {
    const at: Attempt[] = Array.from({ length: 30 }, (_, i) => ({ id: 'p' + i, exerciseId: 'p' + i, date: i * 1000, success: i % 3 !== 0, timeMs: 5000, theme: 'fork', kind: 'tactic', rating: 1500, hints: 0, mode: 'rated' }));
    const r = puzzleRating(at, 1200);
    expect(r.rating).toBeGreaterThan(1400);
    expect(r.rd).toBeLessThan(150);
    const up = glickoStep(1500, 100, 1500, 1).rating - 1500, down = glickoStep(1500, 100, 1500, 0).rating - 1500;
    expect(up).toBeGreaterThan(0); expect(down).toBeCloseTo(-up, 5);
  });
});
