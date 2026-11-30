// Smaller insights that make the coach personal: calculation horizon, tilt,
// the 2500 Shadow, road-to-target forecast, report card, chess-language level
// and the "since you were last here" recap.
import type { GameRecord } from './types';
import type { Attempt, RatingEntry } from '../store/db';
import type { SkillReport } from './skills';
import { gameAccuracy } from './review';
import { scoreFor } from './strength';
import { themeRatings } from '../training/srs';
import { gameRating } from './ratingModel';

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const forcing = (san?: string) => !!san && /[x+#]/.test(san);

// ---------------- Calculation horizon
export interface Horizon { byDepth: { depth: number; chances: number; completed: number }[]; horizon: number | null; text: string }
/**
 * For every forcing combination the engine found for you (captures/checks),
 * how many of YOUR moves of it you actually played in the game. Depth 1 = the
 * first move, 2 = you also found the follow-up, and so on.
 */
export function calcHorizon(games: GameRecord[], attempts: Attempt[] = []): Horizon {
  const stats = [1, 2, 3, 4].map((depth) => ({ depth, chances: 0, completed: 0 }));
  for (const g of games) {
    const a = g.analysis;
    if (!a) continue;
    for (const m of a.moves) {
      if (m.color !== g.userColor || m.winLoss === undefined) continue;
      const line = m.bestLineUci, sans = m.bestLine;
      if (line.length < 1 || !forcing(sans[0]) || (m.bestCp ?? 0) < 150 || (m.secondCp !== undefined && (m.bestCp ?? 0) - m.secondCp < 120)) continue;
      // Length of the forcing part, in your moves.
      let mine = 0;
      for (let i = 0; i < Math.min(line.length, 7); i += 2) { if (!forcing(sans[i])) break; mine++; }
      mine = Math.min(4, mine);
      let done = 0;
      for (let k = 0; k < mine; k++) {
        const ply = m.ply + 2 * k;
        if (g.moves[ply] !== line[2 * k]) break;
        if (k > 0 && g.moves[ply - 1] !== line[2 * k - 1]) break; // opponent left the line: stop counting
        done++;
      }
      for (let d = 1; d <= mine; d++) { stats[d - 1].chances++; if (done >= d) stats[d - 1].completed++; }
    }
  }
  // Puzzles add evidence: mate in 2 and 3 are depth 2 and 3.
  for (const [theme, d] of [['mate_in_2', 2], ['mate_in_3', 3]] as const) {
    const at = attempts.filter((x) => x.theme === theme);
    stats[d - 1].chances += at.length; stats[d - 1].completed += at.filter((x) => x.success && !x.hints).length;
  }
  let horizon: number | null = null;
  for (const s of stats) if (s.chances >= 3) { if (s.completed / s.chances >= 0.5) horizon = s.depth; else break; }
  const rate = (s: { chances: number; completed: number }) => (s.chances ? Math.round((s.completed / s.chances) * 100) : null);
  const parts = stats.filter((s) => s.chances).map((s) => `${s.depth}-move: ${rate(s)}% of ${s.chances}`);
  const text = !parts.length ? 'Not enough forcing combinations in your games yet.'
    : horizon === null ? `You often miss the first move of a combination. ${parts.join(' · ')}.`
    : `You reliably see combinations ${horizon} move${horizon === 1 ? '' : 's'} deep (${horizon * 2 - 1} half-moves). Train just beyond that: ${horizon + 1}-move lines. ${parts.join(' · ')}.`;
  return { byDepth: stats, horizon, text };
}

// ---------------- Tilt guard
export interface Tilt { afterLosses: { streak: number; games: number; accuracy: number | null; score: number | null }[]; byHour: { label: string; games: number; accuracy: number | null }[]; warning: string | null; facts: string[] }
export function tiltReport(gamesIn: GameRecord[], now = Date.now()): Tilt {
  const games = gamesIn.filter((g) => g.analysis && g.source === 'import').sort((a, b) => a.date - b.date);
  const buckets = [0, 1, 2].map((streak) => ({ streak, acc: [] as number[], sc: [] as number[] }));
  let run = 0, prev = 0;
  for (const g of games) {
    if (g.date - prev > 45 * 60000) run = 0; // a new session
    const b = buckets[Math.min(2, run)];
    b.acc.push(g.analysis!.accuracy[g.userColor]); b.sc.push(scoreFor(g) ?? 0.5);
    run = scoreFor(g) === 0 ? run + 1 : 0; prev = g.date;
  }
  const afterLosses = buckets.map((b) => ({ streak: b.streak, games: b.acc.length, accuracy: avg(b.acc), score: avg(b.sc) }));
  const hours: [string, number, number][] = [['Morning', 5, 12], ['Afternoon', 12, 17], ['Evening', 17, 22], ['Late night', 22, 29]];
  const byHour = hours.map(([label, a, b]) => { const gs = games.filter((g) => { const h = new Date(g.date).getHours(); const hh = h < 5 ? h + 24 : h; return hh >= a && hh < b; }); return { label, games: gs.length, accuracy: avg(gs.map((g) => g.analysis!.accuracy[g.userColor])) }; });
  const facts: string[] = [];
  const [a0, , a2] = afterLosses;
  if (a0.accuracy !== null && a2.accuracy !== null && a2.games >= 3 && a0.accuracy - a2.accuracy >= 3) facts.push(`After two losses in a row your accuracy drops from ${a0.accuracy.toFixed(0)}% to ${a2.accuracy.toFixed(0)}% and you score ${Math.round((a2.score ?? 0) * 100)}%.`);
  const hb = byHour.filter((h) => h.games >= 4 && h.accuracy !== null).sort((x, y) => y.accuracy! - x.accuracy!);
  if (hb.length >= 2 && hb[0].accuracy! - hb[hb.length - 1].accuracy! >= 3) facts.push(`You play best in the ${hb[0].label.toLowerCase()} (${hb[0].accuracy!.toFixed(0)}%) and worst ${hb[hb.length - 1].label === 'Late night' ? 'late at night' : 'in the ' + hb[hb.length - 1].label.toLowerCase()} (${hb[hb.length - 1].accuracy!.toFixed(0)}%).`);
  // Right now: two or more losses in a row in the last few hours.
  const recent = games.filter((g) => now - g.date < 4 * 3600000);
  let streak = 0;
  for (let i = recent.length - 1; i >= 0 && scoreFor(recent[i]) === 0; i--) streak++;
  const warning = streak >= 2 ? `You've lost ${streak} in a row in the last few hours.${a2.games >= 3 && a2.accuracy !== null && a0.accuracy !== null && a2.accuracy < a0.accuracy ? ` Your numbers say games after a losing streak go worse (${a2.accuracy.toFixed(0)}% vs ${a0.accuracy.toFixed(0)}%).` : ''} Do puzzles or review one of the losses before the next game.` : null;
  return { afterLosses, byHour, warning, facts };
}

// ---------------- The 2500 Shadow
/** Share of your moves that are "2500-quality": within 2% winning chances of the engine's best. */
export const SHADOW_TARGET = 82;
export function shadowAgreement(g: GameRecord): number | null {
  const ms = g.analysis?.moves.filter((m) => m.color === g.userColor && m.cls !== 'forced' && m.cls !== 'book');
  if (!ms || ms.length < 5) return null;
  return Math.round((ms.filter((m) => m.winLoss < 2).length / ms.length) * 100);
}
export function shadowTrend(games: GameRecord[]) {
  const pts = games.filter((g) => g.analysis).sort((a, b) => a.date - b.date).map((g) => ({ id: g.id, date: g.date, v: shadowAgreement(g) })).filter((p) => p.v !== null) as { id: string; date: number; v: number }[];
  return { points: pts, recent: avg(pts.slice(-10).map((p) => p.v)), earlier: avg(pts.slice(-30, -10).map((p) => p.v)) };
}

// ---------------- Forecast and the biggest levers
export interface Forecast { current: number; perMonth: number | null; milestones: { target: number; eta: string | null }[]; levers: { key: string; label: string; gain: number; why: string }[] }
export function forecast(ratings: RatingEntry[], pool: string | undefined, current: number, skills: SkillReport, games: GameRecord[], target = 2500): Forecast {
  const pts = ratings.filter((r) => !pool || r.timeControl === pool).filter((r) => Date.now() - r.date < 120 * 86400000).sort((a, b) => a.date - b.date);
  let perMonth: number | null = null;
  if (pts.length >= 8 && pts[pts.length - 1].date - pts[0].date > 14 * 86400000) {
    const xs = pts.map((p) => p.date / (30 * 86400000)), ys = pts.map((p) => p.rating);
    const mx = avg(xs)!, my = avg(ys)!;
    const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / Math.max(1e-9, xs.reduce((s, x) => s + (x - mx) ** 2, 0));
    perMonth = Math.round(slope);
  }
  const milestones = [1800, 2000, 2200, target].filter((t, i, a) => t > current && a.indexOf(t) === i).map((t) => {
    if (!perMonth || perMonth <= 0) return { target: t, eta: null };
    const months = (t - current) / perMonth;
    const d = new Date(Date.now() + months * 30 * 86400000);
    return { target: t, eta: months > 60 ? null : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) };
  });
  // Lever = how much of your lost winning chances happen in that kind of position x how far below your level it is.
  const mine = games.filter((g) => g.analysis).flatMap((g) => g.analysis!.moves.filter((m) => m.color === g.userColor));
  const totalLoss = mine.reduce((s, m) => s + m.winLoss, 0) || 1;
  const A = skills.anchor.rating;
  const levers = skills.core.filter((s) => s.rating !== null && s.rating < A + 40 && s.samples >= 10).map((s) => {
    const share = s.key === 'vision' || s.key === 'imagination' ? 0.15 : Math.min(0.6, (s.samples / Math.max(1, mine.length)) * 1.2);
    const gain = Math.round(Math.max(10, (A + 100 - s.rating!) * share * 0.5));
    return { key: s.key, label: s.label, gain, why: `${s.label} ${s.rating} vs your ${A}: raising it to ${A + 100} is worth about +${gain}.` };
  }).sort((a, b) => b.gain - a.gain).slice(0, 4);
  void totalLoss;
  return { current, perMonth, milestones, levers };
}

// ---------------- Report card
export const grade = (rating: number | null, anchor: number) => {
  if (rating === null) return '–';
  const d = rating - anchor;
  return d >= 150 ? 'A+' : d >= 80 ? 'A' : d >= 30 ? 'B+' : d >= -30 ? 'B' : d >= -80 ? 'C+' : d >= -150 ? 'C' : 'D';
};

// ---------------- Chess-language level
export interface LanguageLevel { level: 1 | 2 | 3 | 4 | 5; rating: number | null; label: string; maxLine: number; words: boolean; text: string }
const LEVELS = ['Learning the squares', 'Reading single moves', 'Reading short lines', 'Fluent', 'Native speaker'];
export function languageLevel(attempts: Attempt[], anchor: number, horizon: number | null): LanguageLevel {
  const lang = attempts.filter((a) => a.theme.startsWith('lang_') || a.theme === 'vis_coords');
  const r = lang.length >= 5 ? Math.round(Object.values(themeRatings(lang.map((a) => ({ ...a, theme: 'lang' })), anchor))[0]) : null;
  const basis = r ?? anchor - 150;
  let level = (basis < 900 ? 1 : basis < 1250 ? 2 : basis < 1600 ? 3 : basis < 1950 ? 4 : 5) as LanguageLevel['level'];
  // Lines in lessons should not go deeper than you can follow.
  if (horizon !== null && horizon <= 1 && level > 2) level = 2 as const;
  const maxLine = [3, 4, 6, 8, 10][level - 1];
  return { level, rating: r, label: LEVELS[level - 1], maxLine, words: level <= 2,
    text: `${LEVELS[level - 1]}${r ? ` (notation rating ${r})` : ''}. Coach lines are kept to ${maxLine / 2} moves${level <= 2 ? ' and shown in plain words' : ''}; harder lessons unlock as this grows.` };
}

// ---------------- Since you were last here
export interface Recap { since: number; games: GameRecord[]; wins: number; losses: number; draws: number; ratingFrom?: number; ratingTo?: number; avgAccuracy: number | null;
  best?: { gameId: string; ply: number; text: string }; worst?: { gameId: string; ply: number; text: string }; bestGame?: { gameId: string; rating: number } }
export function recapSince(gamesIn: GameRecord[], since: number): Recap {
  const games = gamesIn.filter((g) => g.date > since && g.source === 'import').sort((a, b) => a.date - b.date);
  const res = games.map(scoreFor);
  const an = games.filter((g) => g.analysis);
  const all = an.flatMap((g) => g.analysis!.moves.filter((m) => m.color === g.userColor).map((m) => ({ g, m })));
  const brill = all.filter((x) => x.m.cls === 'brilliant' || x.m.cls === 'great').sort((a, b) => (a.m.cls === 'brilliant' ? -1 : 1) - (b.m.cls === 'brilliant' ? -1 : 1))[0];
  const bad = all.filter((x) => x.m.cls === 'blunder' || x.m.cls === 'miss').sort((a, b) => b.m.winLoss - a.m.winLoss)[0];
  const n = (x: { g: GameRecord; m: { ply: number; san: string; color: string } }) => `${Math.floor(x.m.ply / 2) + 1}${x.m.color === 'w' ? '.' : '...'}${x.m.san} vs ${x.g.opponent.name}`;
  const rated = games.filter((g) => g.userElo);
  const gr = an.map((g) => ({ gameId: g.id, rating: gameRating(g.analysis!.accuracy[g.userColor], g.analysis!.moves.filter((m) => m.color === g.userColor).length, g.userElo) })).sort((a, b) => b.rating - a.rating)[0];
  return { since, games, wins: res.filter((s) => s === 1).length, losses: res.filter((s) => s === 0).length, draws: res.filter((s) => s === 0.5).length,
    ratingFrom: rated[0]?.userElo, ratingTo: rated[rated.length - 1]?.userElo,
    avgAccuracy: an.length ? gameAccuracy(an.map((g) => g.analysis!.accuracy[g.userColor])) : null,
    best: brill ? { gameId: brill.g.id, ply: brill.m.ply, text: `${brill.m.cls === 'brilliant' ? 'Brilliant' : 'Great'} move: ${n(brill)}` } : undefined,
    worst: bad ? { gameId: bad.g.id, ply: bad.m.ply, text: `Costliest moment: ${n(bad)} (best was ${bad.m.bestSan})` } : undefined,
    bestGame: gr };
}
