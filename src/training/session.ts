// Builds a practice session: due reviews and your own positions first, then
// fresh puzzles from the library at your level, so a set never runs dry.
import type { AppData } from '../services/data';
import type { DailySession } from '../store/db';
import type { Exercise } from './types';
import { pick } from './select';
import { themeRatings } from './srs';
import { WEAKNESS } from './themes';
import { isEndgameTactic } from './bank';
import { chooseSet, decodePuzzle, loadNear, type LibRow } from './library';
import { buildBoardMap } from '../analysis/boardmap';
import { findHabits } from '../analysis/mistakeDna';

export const TACTIC_THEMES = ['fork', 'pin', 'skewer', 'discovered', 'capture_hanging', 'winning_capture', 'mate_in_1', 'mate_in_2', 'mate_in_3', 'back_rank', 'defense', 'mating_threat', 'advantage', 'promotion', 'trapped', 'remove_defender', 'deflection', 'attraction', 'intermezzo', 'king_attack', 'sacrifice'];

/** Is a square in a board-map region such as "sq-e4", "file-c", "kingside" or "defence-queenside"? */
export const inRegion = (region: string, sq: string) => region.startsWith('sq-') ? sq === region.slice(3) : region.startsWith('file-') ? sq[0] === region.slice(5) : region.startsWith('rank-') ? sq[1] === region.slice(5) : region === 'queenside' || region.endsWith('-queenside') ? 'abc'.includes(sq[0]) : region === 'kingside' || region.endsWith('-kingside') ? 'fgh'.includes(sq[0]) : region === 'centre' || region.endsWith('-centre') ? 'de'.includes(sq[0]) : true;

/** Unseen library puzzles that suit this session. */
async function freshFor(d: AppData, mode: string, theme?: string): Promise<Exercise[]> {
  const themes = mode === 'tactics' ? (theme ? [theme] : TACTIC_THEMES)
    : mode === 'weakness' ? (theme ? [theme] : d.profile.top.map((w) => w.key)).flatMap((k) => WEAKNESS[k]?.train ?? [])
    : mode === 'habit' ? ['defense', 'capture_hanging'] : mode === 'region' || mode === 'egtactics' ? undefined : null;
  if (themes === null) return [];
  const ratings = themeRatings(d.attempts, d.strength.rating);
  const target = (theme && ratings[theme]) || d.strength.rating;
  let rows: LibRow[] = (await loadNear(target, mode === 'region' ? 200 : 150)).filter((r) => r.id.startsWith('li-'));
  if (mode === 'egtactics') rows = rows.filter((r) => r.phase === 'endgame');
  if (mode === 'region' && theme) rows = rows.filter((r) => inRegion(theme, r.moves[1].slice(2, 4)) && (!theme.startsWith('defence') || r.themes.includes('defense')));
  const picked = chooseSet(rows, { themes, count: 40, lo: target - 200, hi: target + 200, seen: new Set(d.attempts.map((a) => a.exerciseId)), rand: Math.random });
  // A puzzle can train several ideas: file it under the one this session is about.
  return picked.map((r) => ({ ...decodePuzzle(r), ...(theme && mode === 'tactics' ? { theme } : {}) }));
}

export async function buildSession(d: AppData, mode: string, theme?: string, dailyItems?: DailySession): Promise<Exercise[]> {
  const extra = await freshFor(d, mode, theme);
  const pool = { exercises: [...d.exercises, ...extra], cards: d.cards, attempts: d.attempts, base: d.strength.rating };
  const byId = new Map(d.exercises.map((e) => [e.id, e]));
  switch (mode) {
    case 'daily': return (dailyItems?.items ?? []).map((i) => byId.get(i.exerciseId)).filter(Boolean) as Exercise[];
    case 'weakness': {
      const keys = theme ? [theme] : d.profile.top.map((w) => w.key);
      const out: Exercise[] = [];
      const ex = new Set<string>();
      for (const k of keys) for (const e of pick(pool, { themes: WEAKNESS[k]?.train ?? [], count: theme ? 8 : 3, exclude: ex, seed: k.length * 7 + Date.now() % 1000 })) { ex.add(e.id); out.push(e); }
      // Your own positions tagged with that weakness come first.
      const own = d.ownExercises.filter((e) => keys.includes(e.weakness ?? '') && !ex.has(e.id)).slice(0, 3);
      return [...own, ...out].slice(0, theme ? 10 : 9);
    }
    case 'tactics': return pick(pool, { themes: theme ? [theme] : TACTIC_THEMES, kinds: ['tactic', 'own_mistake'], count: 10 });
    case 'endgame': return pick(pool, { kinds: ['endgame'], count: 5, ...(theme === 'practical' ? { themes: ['eg_rook', 'eg_pawn', 'eg_minor', 'eg_queen'] } : {}) }).filter((e) => theme !== 'practical' || e.source === 'bank');
    case 'egtactics': return pick({ ...pool, exercises: pool.exercises.filter(isEndgameTactic) }, { count: 8 });
    case 'mistakes': return pick({ ...pool, exercises: d.ownExercises }, { count: 10 });
    case 'review': { const now = Date.now(); return d.exercises.filter((e) => { const c = d.cards.get(e.id); return c && c.due <= now; }).slice(0, 15); }
    case 'region': {
      // Your own mistakes where the fight was in this region, then bank puzzles whose answer lands there.
      if (!theme) return [];
      const map = buildBoardMap(d.games, d.strength.rating);
      const all = [...map.wings, ...map.files, ...map.ranks, ...Object.values(map.squares), ...Object.values(map.attack), ...Object.values(map.defence)];
      const reg = all.find((r) => r.key === theme);
      const own = (reg?.errorPlies ?? []).map((x) => byId.get(`game-${x.gameId}-${x.ply}`)).filter(Boolean) as Exercise[];
      const wantDefence = theme.startsWith('defence');
      const bank = pick({ ...pool, exercises: pool.exercises.filter((e) => e.source === 'bank' && e.solution[0] && inRegion(theme, e.solution[0].slice(2, 4)) && (!wantDefence || e.theme === 'defense' || e.theme === 'mating_threat')) }, { count: Math.max(4, 10 - own.length), includeDue: false });
      return [...own.slice(0, 6), ...bank].slice(0, 10);
    }
    case 'habit': {
      const h = findHabits(d.games).find((x) => x.id === theme);
      const own = (h?.examples ?? []).map((x) => byId.get(`game-${x.gameId}-${x.ply}`)).filter(Boolean) as Exercise[];
      const fill = pick(pool, { themes: ['defense', 'capture_hanging', 'mating_threat'], count: Math.max(3, 8 - own.length), includeDue: false });
      return [...own, ...fill].slice(0, 10);
    }
    default: return [];
  }
}
