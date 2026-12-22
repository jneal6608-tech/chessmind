// The monthly exam: 16 positions, the same all month, pitched around your level.
import { BANK } from './bank';
import { brilliantHunt, rng, shuffle } from './drills';
import type { Exercise } from './types';

export const SECTIONS = [
  { key: 'tactics', label: 'Tactics', n: 4, pick: (e: Exercise) => e.goal === 'best' && e.phase !== 'endgame' && e.solution.length >= 1 },
  { key: 'defence', label: 'Defence', n: 3, pick: (e: Exercise) => e.theme === 'defense' || e.theme === 'mating_threat' },
  { key: 'calculation', label: 'Calculation', n: 3, pick: (e: Exercise) => e.goal === 'best' && e.solution.length >= 3 },
  { key: 'imagination', label: 'Imagination', n: 3, pick: (e: Exercise) => e.goal === 'best' && brilliantHunt().some((x) => x.ex.id === e.id) },
  { key: 'endgame', label: 'Endgames', n: 3, pick: (e: Exercise) => e.goal === 'best' && e.phase === 'endgame' },
] as const;

export function buildExam(month: string, level: number): { ex: Exercise; section: string }[] {
  const r = rng([...month].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const pool = BANK.filter((e) => e.source === 'bank' && (e.goal === 'best' || e.goal === 'hold'));
  const used = new Set<string>();
  const list: { ex: Exercise; section: string }[] = [];
  for (const s of SECTIONS) {
    const near = shuffle(pool.filter((e) => s.pick(e) && !used.has(e.id)), r).sort((a, b) => Math.abs(a.rating - level) - Math.abs(b.rating - level)).slice(0, 30);
    for (const e of shuffle(near, r).slice(0, s.n)) { used.add(e.id); list.push({ ex: e, section: s.key }); }
  }
  return list;
}
