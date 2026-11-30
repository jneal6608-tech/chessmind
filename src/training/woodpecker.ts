// The Woodpecker Method (Smith & Tikkanen): solve the same fixed set of
// tactics again and again, each cycle in about half the time of the last,
// until the patterns are automatic. ChessMind builds the set from YOUR missed
// puzzles and game mistakes first, then engine-verified puzzles at your level.
import type { Exercise } from './types';
import type { Attempt } from '../store/db';
import { rng, shuffle } from './drills';

export interface WoodResult { ok: boolean; ms: number }
export interface WoodCycle { n: number; start: number; end?: number; results: Record<string, WoodResult> }
export interface WoodSet { id: string; created: number; size: number; items: string[]; cycles: WoodCycle[] }

/** Cycles in the classic schedule: after the 7th the set is "done". */
export const MAX_CYCLES = 7;

/** Build a set: your missed puzzles and own mistakes first, then bank tactics near your level. */
export function buildWoodSet(pool: Exercise[], attempts: Attempt[], level: number, size: number, seed = Date.now()): WoodSet {
  const r = rng(seed);
  const solvable = (e: Exercise) => e.goal === 'best' && e.solution.length > 0 && e.kind !== 'endgame';
  const byId = new Map(pool.map((e) => [e.id, e]));
  const missed = [...new Set(attempts.filter((a) => !a.success).map((a) => a.exerciseId))].map((id) => byId.get(id)).filter((e): e is Exercise => !!e && solvable(e));
  const own = pool.filter((e) => e.source === 'game' && solvable(e) && e.solution.length === 1);
  const chosen: Exercise[] = [];
  const add = (es: Exercise[], max: number) => { for (const e of es) { if (chosen.length >= max) break; if (!chosen.includes(e)) chosen.push(e); } };
  add(shuffle(missed, r), Math.round(size * 0.4));
  add(shuffle(own, r), Math.round(size * 0.6));
  // Fill with a spread of themes around your level (slightly below: speed is the point).
  const bank = shuffle(pool.filter((e) => e.source === 'bank' && solvable(e) && Math.abs(e.rating - (level - 100)) <= 300), r);
  const byTheme = new Map<string, Exercise[]>();
  for (const e of bank) (byTheme.get(e.theme) ?? byTheme.set(e.theme, []).get(e.theme)!).push(e);
  const queues = [...byTheme.values()];
  while (chosen.length < size && queues.some((q) => q.length)) for (const q of queues) { const e = q.shift(); if (e && !chosen.includes(e) && chosen.length < size) chosen.push(e); }
  return { id: `wp-${seed}`, created: Date.now(), size: chosen.length, items: shuffle(chosen, r).map((e) => e.id), cycles: [] };
}

export interface CycleStats { n: number; done: number; total: number; correct: number; accuracy: number; timeMs: number; finished: boolean; days: number }
export function cycleStats(set: WoodSet, c: WoodCycle): CycleStats {
  const rs = set.items.map((id) => c.results[id]).filter(Boolean);
  const timeMs = rs.reduce((t, x) => t + x.ms, 0);
  const correct = rs.filter((x) => x.ok).length;
  return { n: c.n, done: rs.length, total: set.items.length, correct, accuracy: rs.length ? correct / rs.length : 0, timeMs, finished: rs.length >= set.items.length, days: c.end ? Math.max(1, Math.ceil((c.end - c.start) / 86400000)) : 0 };
}
/** Target for the next cycle: half the time of the previous finished one (never below 10% of cycle 1). */
export function targetMs(set: WoodSet): number | null {
  const fin = set.cycles.map((c) => cycleStats(set, c)).filter((s) => s.finished);
  if (!fin.length) return null;
  const first = fin[0].timeMs, last = fin[fin.length - 1].timeMs;
  return Math.max(first * 0.1, last / 2);
}
/** The cycle in progress (creating the next one when the last is finished). */
export function currentCycle(set: WoodSet, now = Date.now()): WoodCycle | null {
  const last = set.cycles[set.cycles.length - 1];
  if (last && !cycleStats(set, last).finished) return last;
  if (set.cycles.length >= MAX_CYCLES) return null;
  return { n: set.cycles.length + 1, start: now, results: {} };
}
/** Record one answer; returns the updated set. */
export function recordWood(set: WoodSet, cycle: WoodCycle, id: string, r: WoodResult, now = Date.now()): WoodSet {
  const c: WoodCycle = { ...cycle, results: { ...cycle.results, [id]: r } };
  const fin = set.items.every((x) => c.results[x]);
  if (fin) c.end = now;
  const cycles = set.cycles.some((x) => x.n === c.n) ? set.cycles.map((x) => (x.n === c.n ? c : x)) : [...set.cycles, c];
  return { ...set, cycles };
}
/** Next unsolved item in the cycle. */
export const nextItem = (set: WoodSet, c: WoodCycle) => set.items.find((id) => !c.results[id]) ?? null;
export const fmtMs = (ms: number) => { const s = Math.round(ms / 1000); return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
