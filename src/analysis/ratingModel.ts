// Turning accuracy into a rating. ChessMind's accuracy uses the Lichess
// win-chance formula; the table below maps it to an approximate playing
// strength (similar in spirit to Chess.com's "Game Rating"). It is a model,
// not a measured rating: ratings shown from it are labelled as estimates and
// are anchored to your real rating whenever one is known.

const CURVE: [acc: number, elo: number][] = [
  [40, 250], [55, 500], [65, 800], [70, 1000], [75, 1250], [80, 1500], [84, 1750], [87, 1950], [90, 2150], [93, 2400], [95, 2600], [97, 2800], [99, 3000],
];
export function accuracyToElo(acc: number): number {
  if (acc <= CURVE[0][0]) return CURVE[0][1];
  for (let i = 1; i < CURVE.length; i++) {
    const [a1, e1] = CURVE[i], [a0, e0] = CURVE[i - 1];
    if (acc <= a1) return Math.round(e0 + ((acc - a0) / (a1 - a0)) * (e1 - e0));
  }
  return CURVE[CURVE.length - 1][1];
}
export function eloToAccuracy(elo: number): number {
  if (elo <= CURVE[0][1]) return CURVE[0][0];
  for (let i = 1; i < CURVE.length; i++) {
    const [a1, e1] = CURVE[i], [a0, e0] = CURVE[i - 1];
    if (elo <= e1) return a0 + ((elo - e0) / (e1 - e0)) * (a1 - a0);
  }
  return CURVE[CURVE.length - 1][0];
}

/**
 * Estimated rating for one game from accuracy, like Chess.com's Game Rating.
 * Short games say little, so the estimate leans toward the player's rating
 * (when known) until there are enough moves.
 */
export function gameRating(accuracy: number, moves: number, playerRating?: number): number {
  const raw = accuracyToElo(accuracy);
  if (!playerRating) return Math.round(raw / 25) * 25;
  const w = moves / (moves + 15);
  return Math.round((w * raw + (1 - w) * playerRating) / 25) * 25;
}

/** Elo expected score. */
export const expectedScore = (r: number, o: number) => 1 / (1 + 10 ** ((o - r) / 400));

/** Performance rating from results against rated opponents (smoothed so 100% is not infinite). */
export function resultPerformance(results: { score: number; opp: number }[]): number | null {
  if (!results.length) return null;
  const avg = results.reduce((a, r) => a + r.opp, 0) / results.length;
  const pct = (results.reduce((a, r) => a + r.score, 0) + 0.5) / (results.length + 1);
  return Math.round(avg + 400 * Math.log10(pct / (1 - pct)));
}

/** Shrink an estimate toward a prior: n samples vs n0 "virtual" samples of the prior. */
export const shrink = (value: number, prior: number, n: number, n0: number) => prior + (value - prior) * (n / (n + n0));
