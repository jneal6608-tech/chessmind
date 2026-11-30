// The coach's picture of you: every report computed once from your data and
// kept in memory until the data changes (new games, attempts, settings).
import { useEffect, useMemo, useState } from 'react';
import type { AppData } from './data';
import { computeSkills, pickAnchor, type SkillReport, type SkillRating } from '../analysis/skills';
import { buildBoardMap, type BoardMap, type RegionStat } from '../analysis/boardmap';
import { buildStyle, type StyleProfile } from '../analysis/style';
import { recommendOpenings, type OpeningRec } from '../analysis/openingRecs';
import { buildTree, findHoles, type Hole, type TreeNode } from '../analysis/repertoire';
import { findHabits, type Habit } from '../analysis/mistakeDna';
import { calcHorizon, tiltReport, forecast, languageLevel, shadowTrend, recapSince, type Horizon, type Tilt, type Forecast, type LanguageLevel, type Recap } from '../analysis/insights';
import { puzzleRating, type Glicko } from '../training/puzzleRating';
import { getSiteRatings, getVisit, type Visit } from '../sync/session';
import type { SiteRatings } from '../sync/chesscom';
import { onDataChange } from '../store/db';
import { scoreFor } from '../analysis/strength';
import { numbered } from '../chess/language';

export interface Slot {
  kind: string;
  /** Category label: "Skill", "Square", "File", "Opening line", ... */
  category: string;
  title: string;
  value?: string;
  /** Rating points below your level (bigger = worse). */
  gap: number;
  detail: string;
  action: { label: string; path: string };
  more?: { label: string; path: string };
  /** For square/file slots: squares to light up on a mini board. */
  squares?: string[];
}
export interface CoachState {
  skills: SkillReport;
  map: BoardMap;
  style: StyleProfile;
  recs: OpeningRec[];
  trees: { w: TreeNode; b: TreeNode };
  holes: Hole[];
  habits: Habit[];
  horizon: Horizon;
  tilt: Tilt;
  forecast: Forecast;
  language: LanguageLevel;
  shadow: ReturnType<typeof shadowTrend>;
  puzzles: Glicko;
  site?: SiteRatings;
  visit?: Visit;
  recap: Recap | null;
  weaknesses: Slot[];
  strengths: Slot[];
  discoveries: string[];
}

/** Parts that depend only on your games: recomputed when games change, not after every puzzle. */
let gameCache: { key: string; map: BoardMap; trees: { w: TreeNode; b: TreeNode }; holes: Hole[]; habits: Habit[]; tilt: Tilt; shadow: ReturnType<typeof shadowTrend> } | null = null;
const gamesKey = (d: AppData, anchor: number) => `${anchor}|${d.games.length}|${d.games.map((g) => (g.analysis ? g.analysis.analyzedAt : 0)).reduce((a, b) => a + b, 0)}|${d.games[d.games.length - 1]?.id ?? ''}`;

export function computeCoach(d: AppData, site?: SiteRatings, visit?: Visit): CoachState {
  const anchor = pickAnchor(d.games, d.strength.rating, d.settings.ratingPool, site as unknown as Record<string, number | undefined>);
  const skills = computeSkills(d.games, d.attempts, anchor);
  const key = gamesKey(d, anchor.rating);
  if (!gameCache || gameCache.key !== key) {
    const overall = d.games.length ? d.games.reduce((s, g) => s + (scoreFor(g) ?? 0.5), 0) / d.games.length : 0.5;
    const trees = { w: buildTree(d.games, 'w'), b: buildTree(d.games, 'b') };
    gameCache = { key, map: buildBoardMap(d.games, anchor.rating), trees, holes: [...findHoles(trees.w, 'w', overall), ...findHoles(trees.b, 'b', overall)].sort((a, b) => b.weight - a.weight),
      habits: findHabits(d.games), tilt: tiltReport(d.games), shadow: shadowTrend(d.games) };
  }
  const { map, trees, holes, habits, tilt, shadow } = gameCache;
  const style = buildStyle(d.games, skills);
  const recs = recommendOpenings(style, skills);
  const horizon = calcHorizon(d.games, d.attempts);
  const fc = forecast(d.ratings, anchor.pool, anchor.rating, skills, d.games, d.settings.targetRating);
  const language = languageLevel(d.attempts, anchor.rating, horizon.horizon);
  const puzzles = puzzleRating(d.attempts, Math.max(600, anchor.rating - 100));
  const recap = visit?.previousSeen ? recapSince(d.games, visit.previousSeen) : null;
  const A = anchor.rating;
  const W: Slot[] = [];
  const S: Slot[] = [];
  const gapOf = (r: number | null) => (r === null ? 0 : A - r);
  const enc = encodeURIComponent;

  // Skill
  const core = skills.core.filter((s) => s.rating !== null && s.samples >= 8 && s.key !== 'middlegame').sort((a, b) => a.rating! - b.rating!);
  for (const s of core.slice(0, 2)) W.push({ kind: 'skill', category: 'Skill', title: s.label, value: String(s.rating), gap: gapOf(s.rating), detail: s.detail, action: s.train!, more: { label: 'Details', path: `progress/skill/${s.key}` } });
  for (const s of core.slice(-2).reverse()) if (gapOf(s.rating) <= -30) S.push({ kind: 'skill', category: 'Skill', title: s.label, value: String(s.rating), gap: gapOf(s.rating), detail: s.detail, action: { label: 'Details', path: `progress/skill/${s.key}` } });
  // Situations: attack/defence per wing, conversion, time trouble
  const sit: { r: RegionStat }[] = [...Object.values(map.attack), ...Object.values(map.defence)].filter((r) => !r.key.endsWith('-all') && r.rating !== null && r.moves >= 10).map((r) => ({ r }));
  const worstSit = sit.sort((a, b) => a.r.rating! - b.r.rating!)[0];
  if (worstSit) W.push({ kind: 'situation', category: 'Situation', title: worstSit.r.label, value: String(worstSit.r.rating), gap: gapOf(worstSit.r.rating), detail: `${worstSit.r.moves} moves in ${worstSit.r.games} games, ${worstSit.r.errors} serious errors. ${worstSit.r.note}`,
    action: { label: 'Train these positions', path: `training/session/region/${worstSit.r.key}` }, more: { label: 'Board map', path: 'progress/map' } });
  const bestSit = sit.sort((a, b) => b.r.rating! - a.r.rating!)[0];
  if (bestSit && gapOf(bestSit.r.rating) <= -40) S.push({ kind: 'situation', category: 'Situation', title: bestSit.r.label, value: String(bestSit.r.rating), gap: gapOf(bestSit.r.rating), detail: `You're at your best here: ${bestSit.r.moves} moves, accuracy ${bestSit.r.accuracy?.toFixed(0)}%. Steer your games toward it.`, action: { label: 'Board map', path: 'progress/map' } });
  for (const k of ['conversion', 'time'] as const) {
    const s = skills.core.find((x) => x.key === k);
    if (s && s.rating !== null && s.samples >= 10 && gapOf(s.rating) >= 60 && !W.some((w) => w.title === s.label)) W.push({ kind: 'situation', category: 'Situation', title: s.label, value: String(s.rating), gap: gapOf(s.rating), detail: s.detail, action: s.train! });
  }
  // Wing
  const wings = map.wings.filter((w) => w.rating !== null && w.moves >= 15).sort((a, b) => a.rating! - b.rating!);
  if (wings[0] && gapOf(wings[0].rating) >= 20) W.push({ kind: 'wing', category: 'Side of the board', title: wings[0].label, value: String(wings[0].rating), gap: gapOf(wings[0].rating), detail: `${wings[0].moves} moves where the fight was here; ${wings[0].errors} serious errors. ${wings[0].note}`,
    action: { label: 'Train these positions', path: `training/session/region/${wings[0].key}` }, more: { label: 'Board map', path: 'progress/map' }, squares: [] });
  // Square
  const sqs = Object.values(map.squares).filter((s) => s.rating !== null && s.moves >= 8).sort((a, b) => a.rating! - b.rating!);
  if (sqs[0]) W.push({ kind: 'square', category: 'Square', title: `The ${sqs[0].label} square`, value: String(sqs[0].rating), gap: gapOf(sqs[0].rating), detail: `When ${sqs[0].label} is the key square you go wrong ${sqs[0].errors} time${sqs[0].errors === 1 ? '' : 's'} in ${sqs[0].moves} moves. ${sqs[0].note}`,
    action: { label: `Train ${sqs[0].label} positions`, path: `training/session/region/${sqs[0].key}` }, more: { label: 'Board map', path: 'progress/map' }, squares: [sqs[0].label] });
  // File
  const files = map.files.filter((f) => f.rating !== null && f.moves >= 10).sort((a, b) => a.rating! - b.rating!);
  if (files[0]) W.push({ kind: 'file', category: 'File', title: `The ${files[0].label}`, value: String(files[0].rating), gap: gapOf(files[0].rating), detail: `${files[0].errors} serious errors in ${files[0].moves} moves where the ${files[0].label} mattered. ${files[0].note}`,
    action: { label: `Train ${files[0].label} positions`, path: `training/session/region/${files[0].key}` }, more: { label: 'Board map', path: 'progress/map' }, squares: [1, 2, 3, 4, 5, 6, 7, 8].map((r) => files[0].key.slice(5) + r) });
  // Key square occupation
  const pres = map.presence.filter((p) => p.games >= 3 && p.delta <= -0.15).sort((a, b) => a.delta - b.delta)[0];
  if (pres) W.push({ kind: 'presence', category: 'Position type', title: pres.label, value: `${Math.round(pres.score * 100)}%`, gap: Math.round(-pres.delta * 400), detail: `In ${pres.games} games with ${pres.label.toLowerCase().replace(/^your/, 'your').replace(/^their/, 'their')} you scored ${Math.round(pres.score * 100)}%.`, action: { label: 'Board map', path: 'progress/map' }, squares: [pres.key.split('-')[2]] });
  // Opening line / repertoire hole
  const lines = skills.lines.filter((l) => l.samples >= 3 && l.rating !== null).sort((a, b) => a.rating! - b.rating!);
  if (lines[0] && gapOf(lines[0].rating) >= 30) W.push({ kind: 'opening', category: 'Opening line', title: lines[0].label, value: String(lines[0].rating), gap: gapOf(lines[0].rating), detail: `As ${lines[0].color === 'w' ? 'White' : 'Black'}. ${lines[0].detail}`, action: { label: 'Fix it', path: 'openings/mine' } });
  if (holes[0]) W.push({ kind: 'hole', category: 'Repertoire hole', title: holes[0].path.length ? (() => { const st = Math.max(0, holes[0].path.length - 4); return numbered(holes[0].path.slice(st), st % 2 === 0 ? 'w' : 'b', Math.floor(st / 2) + 1); })() : 'First move', value: `${holes[0].games} games`, gap: Math.round(holes[0].weight * 3), detail: holes[0].text,
    action: { label: 'Drill the fix', path: `openings/hole/${holes[0].color}/${enc(holes[0].uciPath.join(','))}` } });
  const bestLine = skills.lines.filter((l) => l.samples >= 3 && l.rating !== null).sort((a, b) => b.rating! - a.rating!)[0];
  if (bestLine && gapOf(bestLine.rating) <= -40) S.push({ kind: 'opening', category: 'Opening line', title: bestLine.label, value: String(bestLine.rating), gap: gapOf(bestLine.rating), detail: `Your best line as ${bestLine.color === 'w' ? 'White' : 'Black'}. ${bestLine.detail}`, action: { label: 'Openings', path: 'openings/mine' } });
  // Endgame type
  const egs = skills.endgames.filter((e) => e.rating !== null && e.samples >= 10).sort((a, b) => a.rating! - b.rating!);
  if (egs[0] && gapOf(egs[0].rating) >= 20) W.push({ kind: 'endgame', category: 'Endgame type', title: egs[0].label, value: String(egs[0].rating), gap: gapOf(egs[0].rating), detail: egs[0].detail, action: { label: 'Endgame drills', path: 'train/endgames' } });
  // Tactic pattern
  const mts = skills.motifs.filter((m) => m.rating !== null && m.samples >= 3).sort((a, b) => a.rating! - b.rating!);
  if (mts[0] && gapOf(mts[0].rating) >= 20) W.push({ kind: 'motif', category: 'Tactic', title: mts[0].label, value: String(mts[0].rating), gap: gapOf(mts[0].rating), detail: mts[0].detail, action: mts[0].train! });
  if (mts.length > 1 && gapOf(mts[mts.length - 1].rating) <= -40) S.push({ kind: 'motif', category: 'Tactic', title: mts[mts.length - 1].label, value: String(mts[mts.length - 1].rating), gap: gapOf(mts[mts.length - 1].rating), detail: mts[mts.length - 1].detail, action: mts[mts.length - 1].train! });
  // Habit (Mistake DNA)
  if (habits[0]) W.push({ kind: 'habit', category: 'Habit', title: habits[0].name, value: `${habits[0].count}×`, gap: habits[0].cost, detail: `${habits[0].text} Fix: ${habits[0].fix}`, action: { label: 'Practise these positions', path: `training/session/habit/${habits[0].id}` }, more: { label: 'All habits', path: 'progress/dna' } });
  // Strengths from style
  if (style.sharpEdge !== null && Math.abs(style.sharpEdge) >= 50) S.push({ kind: 'style', category: 'Style', title: style.sharpEdge > 0 ? 'Sharp positions' : 'Quiet positions', value: `${style.sharpEdge > 0 ? '+' : ''}${style.sharpEdge}`, gap: -Math.abs(style.sharpEdge),
    detail: style.sharpEdge > 0 ? 'Your tactics and calculation are ahead of your positional play. Openings that create sharp positions suit you.' : 'Your strategic play and technique are ahead of your tactics. Steer for structured positions.', action: { label: 'Openings for you', path: 'openings' } });
  const stretch = recs.find((r) => r.kind === 'stretch');
  if (stretch) S.push({ kind: 'stretch', category: 'Try something new', title: stretch.name, gap: -1, detail: stretch.why, action: { label: 'Open the course', path: stretch.courseId ? `openings/course/${stretch.courseId}` : 'openings' } });

  // Discoveries: the "huh, interesting" facts.
  const disc = [...map.headlines, ...tilt.facts, ...style.facts.slice(1, 3)];
  if (horizon.horizon !== null) disc.push(horizon.text.split('. ')[0] + '.');
  if (style.mirror) disc.push(style.mirror.summary);
  return { skills, map, style, recs, trees, holes, habits, horizon, tilt, forecast: fc, language, shadow, puzzles, site, visit, recap,
    weaknesses: W.sort((a, b) => b.gap - a.gap), strengths: S, discoveries: [...new Set(disc)].slice(0, 6) };
}

let memo: { d: AppData; c: CoachState } | null = null;
/** The coach state for the current data (recomputed only when data changes). */
export function useCoach(d: AppData | null): CoachState | null {
  const [site, setSite] = useState<SiteRatings | undefined>();
  const [visit, setVisit] = useState<Visit | undefined>();
  const [, tick] = useState(0);
  useEffect(() => { const load = () => { getSiteRatings().then(setSite); getVisit().then(setVisit); }; load(); return onDataChange(() => { load(); tick((x) => x + 1); }); }, []);
  return useMemo(() => {
    if (!d) return null;
    if (memo && memo.d === d && memo.c.site === site && memo.c.visit?.previousSeen === visit?.previousSeen) return memo.c;
    const c = computeCoach(d, site, visit);
    memo = { d, c };
    return c;
  }, [d, site, visit?.previousSeen]);
}
export type { SkillRating };
