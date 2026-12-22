// The first / back / forward / last buttons under a move list. Arrow keys work too.
import { useEffect } from 'react';
const P: Record<string, string> = { first: 'M6 5v14M19 5l-9 7 9 7z', prev: 'M16 5l-9 7 9 7z', next: 'M8 5l9 7-9 7z', last: 'M18 5v14M5 5l9 7-9 7z' };
export function Stepper({ at, max, min = 0, onGo, keys = true }: { /** Listen to the arrow keys (off when the screen has its own). */ keys?: boolean; at: number; min?: number; max: number; onGo: (n: number) => void }) {
  useEffect(() => {
    if (!keys) return;
    const f = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft' && at > min) { e.preventDefault(); onGo(at - 1); }
      if (e.key === 'ArrowRight' && at < max) { e.preventDefault(); onGo(at + 1); }
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [at, max, min, onGo, keys]);
  const b = (k: string, label: string, to: number, off: boolean) => (
    <button className="btn flex-1 !px-0" aria-label={label} disabled={off} onClick={() => onGo(to)}><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d={P[k]} /></svg></button>
  );
  return <div className="flex gap-1.5">{b('first', 'First move', min, at <= min)}{b('prev', 'Back', at - 1, at <= min)}{b('next', 'Forward', at + 1, at >= max)}{b('last', 'Last move', max, at >= max)}</div>;
}
