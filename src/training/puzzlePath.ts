// The puzzle path: solve rated puzzles to climb through levels. Each level
// takes a few more solves than the last; the names are chess pieces and titles.
const TIERS = ['Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King', 'Tactician', 'Expert', 'Master', 'Grandmaster'];
const PER_TIER = 5;
export interface PathLevel { level: number; name: string; tier: number; step: number; into: number; need: number }
export function pathLevel(solved: number): PathLevel {
  let level = 1, left = Math.max(0, Math.floor(solved));
  const need = (l: number) => 5 + Math.floor((l - 1) / 2) * 2;
  while (left >= need(level)) { left -= need(level); level++; }
  const tier = Math.min(TIERS.length - 1, Math.floor((level - 1) / PER_TIER));
  const step = tier === TIERS.length - 1 ? level - tier * PER_TIER : ((level - 1) % PER_TIER) + 1;
  return { level, name: `${TIERS[tier]} ${step}`, tier, step, into: left, need: need(level) };
}
/** Solves that count toward the path. */
export const PATH_MODES = new Set(['rated', 'pressure', 'rush', 'custom']);
