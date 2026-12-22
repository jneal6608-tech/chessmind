// Move classification labels, glyphs and one-line meanings, shared by every screen.
import type { MoveClass } from '../analysis/types';

export const CLASS_LABEL: Record<MoveClass, string> = {
  brilliant: 'Brilliant', great: 'Great', best: 'Best', excellent: 'Excellent', good: 'Good', book: 'Book',
  inaccuracy: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder', forced: 'Forced',
};
export const CLASS_MEANING: Record<MoveClass, string> = {
  brilliant: 'A sacrifice that works: it gives up material and the position stays good.',
  great: 'The only good move: every other move was much worse.',
  best: "Stockfish's first choice.",
  excellent: 'Almost as good as the best move.',
  good: 'A reasonable move that loses a little.',
  book: 'Known opening theory.',
  inaccuracy: 'Loses some of your winning chances.',
  mistake: 'Loses a lot of your winning chances.',
  miss: 'Your opponent had just erred and you let the chance go.',
  blunder: 'Changes the result: throws away a big part of the game.',
  forced: 'The only legal move.',
};
export const CLASS_ORDER: MoveClass[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

/** The same colours as in index.css, for charts. */
export const CLASS_HEX: Record<MoveClass, string> = {
  brilliant: '#26c2a3', great: '#7ca8d0', best: '#81b64c', excellent: '#95c25f', good: '#8b8987', book: '#d5a47d',
  inaccuracy: '#f7c631', mistake: '#ffa459', miss: '#ff7769', blunder: '#fa5a48', forced: '#8b8987',
};
export function badgeFor(square: string, cls: MoveClass) {
  return { square, cls, title: `${CLASS_LABEL[cls]}: ${CLASS_MEANING[cls]}` };
}
