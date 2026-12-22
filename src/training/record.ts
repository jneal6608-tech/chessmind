// One place that records a result: the attempt (ratings), the review card, and
// for library puzzles you missed, the puzzle itself so it can come back.
import { attempts, srs } from '../store/db';
import type { Exercise } from './types';
import { nextCard } from './srs';
import { uid } from '../chess/util';
import { isLibraryId, rememberPuzzle } from './library';

export async function recordAttempt(ex: Exercise, r: { success: boolean; timeMs: number; hints: number; mode: string; theme?: string }): Promise<void> {
  const card = await srs.get(ex.id);
  // A solved library puzzle doesn't need to return: there are thousands of fresh ones.
  if (!isLibraryId(ex.id) || !r.success || card) {
    await rememberPuzzle(ex);
    await srs.put(nextCard(card, ex.id, r.success && r.hints === 0, r.timeMs));
  }
  await attempts.add({ id: uid(), exerciseId: ex.id, date: Date.now(), success: r.success, timeMs: r.timeMs, theme: r.theme ?? ex.theme, kind: ex.kind, rating: ex.rating, hints: r.hints, mode: r.mode });
}
