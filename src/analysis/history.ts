// "You've done this before": the same kind of mistake in your earlier games.
import type { GameRecord, MoveAnalysis } from './types';

const SERIOUS = new Set(['blunder', 'mistake', 'miss']);
/** Below this the cause of a mistake is a guess, and guesses are not repeated back to you. */
const SURE = 0.5;
const causeOf = (m: MoveAnalysis) => (m.tags[0] && m.tags[0].confidence >= SURE && SERIOUS.has(m.cls) ? m.tags[0].key : null);

export interface PastMistakes { key: string; count: number; games: number; /** Newest first, at most three. */ recent: { gameId: string; ply: number; san: string; opponent: string; date: number }[] }
export function sameMistakeBefore(games: GameRecord[], g: GameRecord, m: MoveAnalysis): PastMistakes | null {
  const key = m.color === g.userColor ? causeOf(m) : null;
  if (!key) return null;
  const hits = games.filter((x) => x.id !== g.id && x.date < g.date && x.analysis).sort((a, b) => b.date - a.date)
    .flatMap((x) => x.analysis!.moves.filter((y) => y.color === x.userColor && causeOf(y) === key).reverse().map((y) => ({ gameId: x.id, ply: y.ply, san: y.san, opponent: x.opponent.name, date: x.date })));
  if (!hits.length) return null;
  return { key, count: hits.length, games: new Set(hits.map((h) => h.gameId)).size, recent: hits.slice(0, 3) };
}
