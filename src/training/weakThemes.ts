// Which puzzle ideas to lean on: the ones you miss in your games, and the ones
// you keep getting wrong in training.
import type { SkillReport } from '../analysis/skills';
import type { Attempt } from '../store/db';
import { THEME_LABEL } from './themes';

export interface WeakTheme { theme: string; label: string; from: 'games' | 'puzzles'; why: string; score: number }
const GAME_THEME: Record<string, string[]> = { mate: ['mate_in_1', 'mate_in_2'], back_rank_mate: ['back_rank'], winning_capture: ['capture_hanging'] };

export function weakThemes(skills: Pick<SkillReport, 'motifs' | 'anchor'> | undefined, attempts: Attempt[], max = 6): WeakTheme[] {
  const out = new Map<string, WeakTheme>();
  const add = (w: WeakTheme) => { const cur = out.get(w.theme); if (!cur || cur.score < w.score) out.set(w.theme, w); };
  for (const m of skills?.motifs ?? []) {
    const gap = m.rating === null ? 0 : skills!.anchor.rating - m.rating;
    if (gap < 15) continue;
    const k = m.key.slice(3);
    for (const t of GAME_THEME[k] ?? [k]) add({ theme: t, label: THEME_LABEL[t] ?? m.label, from: 'games', score: gap, why: `You see this at about ${m.rating} level in your games, below your ${skills!.anchor.rating}.` });
  }
  // The last 12 tries at each theme: recent form, not old history.
  const by = new Map<string, Attempt[]>();
  for (const a of [...attempts].sort((x, y) => y.date - x.date)) {
    if (a.kind !== 'tactic' || !THEME_LABEL[a.theme]) continue;
    const l = by.get(a.theme) ?? by.set(a.theme, []).get(a.theme)!;
    if (l.length < 12) l.push(a);
  }
  for (const [t, l] of by) {
    const missed = l.filter((a) => !a.success || a.hints > 0).length;
    if (l.length >= 4 && missed / l.length >= 0.5) add({ theme: t, label: THEME_LABEL[t], from: 'puzzles', score: 200 * (missed / l.length), why: `You missed ${missed} of your last ${l.length}.` });
  }
  return [...out.values()].sort((a, b) => b.score - a.score).slice(0, max);
}
