// Opening recommendations from YOUR games: openings that fit how you play,
// "stretch" openings outside your usual style that your strengths say you
// would handle well, openings to keep, and ones to fix or replace.
import { COURSES, type Course } from '../data/repertoire';
import { PROFILES, type OpeningProfile } from '../data/openingInfo';
import type { StyleProfile } from './style';
import type { SkillReport, SkillRating } from './skills';

export type RecKind = 'fit' | 'stretch' | 'keep' | 'fix';
export interface OpeningRec { kind: RecKind; courseId?: string; name: string; color: 'w' | 'b'; why: string; score: number; rating?: number | null; vs?: string }

/** Which Lichess opening names belong to a course. */
export const COURSE_MATCH: Record<string, RegExp> = {
  italian: /Italian Game|Giuoco|Two Knights/, london: /London System/, caro: /Caro-Kann/, 'e5-black': /^(King's Pawn Game|Italian Game|Four Knights|Philidor|Bishop's Opening)/,
  qgd: /Queen's Gambit Declined/, qg: /Queen's Gambit/, ruy: /Ruy Lopez|Spanish/, scotch: /Scotch/, 'anti-sicilian': /Sicilian Defense: Alapin/, french: /French Defense/,
  scandi: /Scandinavian/, 'acc-dragon': /Accelerated Dragon|Hyperaccelerated/, kid: /King's Indian Defense/, slav: /Slav Defense/, vienna: /Vienna/, english: /English Opening/,
  catalan: /Catalan/, 'kings-gambit': /King's Gambit/, najdorf: /Najdorf/, nimzo: /Nimzo-Indian/, grunfeld: /Gr(ü|ue)nfeld/, petroff: /Petrov|Russian Game/, pirc: /Pirc/,
  dutch: /Dutch Defense/, dragon: /Sicilian Defense: Dragon/, sveshnikov: /Sveshnikov|Lasker-Pelikan/, 'smith-morra': /Smith-Morra/, evans: /Evans Gambit/, trompowsky: /Trompowsky/,
  reti: /R(é|e)ti/, alekhine: /Alekhine Defense/, benoni: /Benoni/, benko: /Benko|Volga/, 'queens-indian': /Queen's Indian/,
};
const ENDGAME_FRIENDLY = new Set(['caro', 'petroff', 'slav', 'qgd', 'london', 'scandi', 'english', 'catalan', 'ruy']);
const CHAR_TARGET = { sharp: 80, balanced: 55, positional: 30 } as const;
const THEORY_TARGET = { light: 25, medium: 55, heavy: 85 } as const;
const APPROACH_RISK = { attacking: 80, counterattacking: 60, solid: 35, defensive: 20 } as const;

/** First move(s) of a course: White's first move, or [White's move, Black's reply]. */
export function courseStart(c: Course): string[] { const t = c.lines[0]?.san.split(/\s+/) ?? []; return c.color === 'w' ? t.slice(0, 1) : t.slice(0, 2); }

export function fitScore(p: OpeningProfile, s: StyleProfile): number {
  const ax = Object.fromEntries(s.axes.map((a) => [a.key, a.value]));
  const d = Math.abs(ax.aggression - CHAR_TARGET[p.character]) * 0.4 + Math.abs(ax.openness - CHAR_TARGET[p.character]) * 0.2
    + Math.abs(ax.theory - THEORY_TARGET[p.theory]) * 0.2 + Math.abs(ax.risk - APPROACH_RISK[p.approach]) * 0.2;
  return Math.round(100 - d);
}
/** How well your measured skills suit the opening (rating points above/below your level). */
export function strengthScore(id: string, p: OpeningProfile, sk: SkillReport): { score: number; reasons: string[] } {
  const r = (k: string) => sk.core.find((x) => x.key === k)?.rating ?? null;
  const A = sk.anchor.rating;
  const rel = (k: string) => { const v = r(k); return v === null ? 0 : v - A; };
  const reasons: string[] = [];
  let s = 0;
  const say = (k: string, label: string, w: number) => { const v = rel(k); if (r(k) === null) return; s += v * w; if (Math.abs(v) >= 40) reasons.push(`${label} ${v > 0 ? 'is a strength' : 'is a weak spot'} (${r(k)})`); };
  if (p.character === 'sharp') { say('tactics', 'your tactics', 0.5); say('calculation', 'your calculation', 0.5); }
  if (p.character === 'positional') { say('strategy', 'your strategic play', 0.6); say('endgame', 'your endgames', 0.4); }
  if (p.character === 'balanced') { say('middlegame', 'your middlegame', 0.5); }
  if (p.approach === 'attacking') say('attack', 'your attacking', 0.5);
  if (p.approach === 'defensive' || p.approach === 'counterattacking') say('defense', 'your defence', 0.5);
  if (ENDGAME_FRIENDLY.has(id)) say('endgame', 'your endgame technique', 0.3);
  if (p.theory === 'heavy') say('opening', 'your opening knowledge', 0.3);
  return { score: Math.round(s), reasons };
}

export function recommendOpenings(style: StyleProfile, sk: SkillReport): OpeningRec[] {
  const recs: OpeningRec[] = [];
  const A = sk.anchor.rating;
  const yourWhite = Object.entries(style.firstMoves.white).sort((a, b) => b[1] - a[1])[0]?.[0];
  const faced = { e4: Object.values(style.firstMoves.vsE4).reduce((a, b) => a + b, 0), d4: Object.values(style.firstMoves.vsD4).reduce((a, b) => a + b, 0) };
  const played = (c: Course): SkillRating[] => sk.openings.filter((o) => o.color === c.color && COURSE_MATCH[c.id]?.test(o.label));
  // Keep / fix: openings you already play.
  for (const o of sk.openings.filter((x) => x.samples >= 3)) {
    const course = COURSES.find((c) => c.color === o.color && COURSE_MATCH[c.id]?.test(o.label));
    const diff = (o.rating ?? A) - A;
    if (diff >= 40) recs.push({ kind: 'keep', courseId: course?.id, name: o.label, color: o.color!, rating: o.rating, score: diff,
      why: `You perform about ${o.rating} here, ${diff} above your level. ${o.detail}` });
    else if (diff <= -60) recs.push({ kind: 'fix', courseId: course?.id, name: o.label, color: o.color!, rating: o.rating, score: -diff,
      why: `You perform about ${o.rating} here, ${-diff} below your level. ${o.detail}${course ? ` The ${course.name} course teaches its plans.` : ''}` });
  }
  // New openings: fit (habits) and stretch (strengths outside your habits).
  const cand = COURSES.filter((c) => PROFILES[c.id]).map((c) => {
    const p = PROFILES[c.id];
    const start = courseStart(c);
    const relevant = c.color === 'w' ? !yourWhite || start[0] === yourWhite : (start[0] === 'e4' ? faced.e4 : start[0] === 'd4' ? faced.d4 : 1) > 0 || (!faced.e4 && !faced.d4);
    return { c, p, fit: fitScore(p, style), str: strengthScore(c.id, p, sk), relevant, already: played(c).length > 0 };
  }).filter((x) => !x.already);
  const vsText = (c: Course) => (c.color === 'w' ? `as White (starts ${courseStart(c)[0]})` : `as Black against ${c.vs}`);
  for (const color of ['w', 'b'] as const) {
    const pool = cand.filter((x) => x.c.color === color && x.relevant);
    const fits = pool.slice().sort((a, b) => b.fit + b.str.score / 10 - (a.fit + a.str.score / 10)).slice(0, 2);
    for (const f of fits) recs.push({ kind: 'fit', courseId: f.c.id, name: f.c.name, color, score: f.fit, vs: f.c.vs,
      why: `Matches how you play ${vsText(f.c)}: ${f.p.character}, ${f.p.approach}, ${f.p.theory} theory (${f.fit}% style match).${f.str.reasons.length ? ' And ' + f.str.reasons.join(', ') + '.' : ''}` });
    // Stretch: low style match, but your skills say yes.
    const stretch = cand.filter((x) => x.c.color === color && !fits.includes(x) && x.fit < 70 && x.str.score > 15).sort((a, b) => b.str.score - a.str.score).slice(0, 2);
    for (const s of stretch) recs.push({ kind: 'stretch', courseId: s.c.id, name: s.c.name, color, score: s.str.score, vs: s.c.vs,
      why: `Not your usual style (${s.fit}% match: it is ${s.p.character} and ${s.p.approach}), but ${s.str.reasons.join(', ') || 'your skills suit it'}. ${s.p.suits}` });
  }
  return recs;
}
