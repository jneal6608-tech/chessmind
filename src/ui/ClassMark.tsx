// The round mark for a move's class: ?? on a blunder, a star on the best move.
import type { ReactNode } from 'react';
import type { MoveClass } from '../analysis/types';
import { CLASS_LABEL } from './classes';
const TEXT: Partial<Record<MoveClass, string>> = { brilliant: '!!', great: '!', inaccuracy: '?!', mistake: '?', blunder: '??' };
const PATH: Partial<Record<MoveClass, ReactNode>> = {
  best: <path d="M12 3.6l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.5l-5.1 2.8L8 13.6l-4.3-4 5.8-.7z" fill="currentColor" />,
  excellent: <path d="M5 11h3v8H5zM9.5 11l3-6.5c1.6 0 2.2 1.1 1.9 2.6L14 9.5h4c1.2 0 1.9.9 1.6 2l-1.4 5.8c-.2 1-1 1.7-2 1.7H9.5z" fill="currentColor" />,
  good: <path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />,
  book: <path d="M12 7.5C10 6 7 5.5 4.5 6v11c2.5-.5 5.5 0 7.5 1.5 2-1.5 5-2 7.5-1.5V6c-2.5-.5-5.5 0-7.5 1.5zM12 7.5V18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />,
  miss: <path d="M7.5 7.5l9 9M16.5 7.5l-9 9" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />,
  forced: <path d="M5 12h12M12.5 7l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />,
};
/** Only the drawing, for places that bring their own circle. */
export function ClassGlyph({ k }: { k: MoveClass }) {
  return PATH[k] ? <svg viewBox="0 0 24 24" width="78%" height="78%" aria-hidden>{PATH[k]}</svg> : <>{TEXT[k]}</>;
}
export function ClassMark({ k, size = 22 }: { k: MoveClass; size?: number }) {
  return <span role="img" aria-label={CLASS_LABEL[k]} className={`grid shrink-0 place-items-center rounded-full bg-cls-${k} font-extrabold leading-none text-white`} style={{ width: size, height: size, fontSize: size * 0.52 }}><ClassGlyph k={k} /></span>;
}
