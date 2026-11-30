// Shared drill plumbing: a page shell with score dots, and saving each answer
// as a training attempt (so the Vision / Calculation / Imagination / Language
// ratings update).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { attempts as AT } from '../../store/db';
import { uid } from '../../chess/util';
import { playSound } from '../../services/sound';

export function useDrill(theme: string) {
  const [marks, setMarks] = useState<boolean[]>([]);
  const t0 = useRef(Date.now());
  const restart = () => { t0.current = Date.now(); };
  const record = async (success: boolean, rating: number, extra: { id?: string; hints?: number } = {}) => {
    playSound(success ? 'good' : 'bad');
    setMarks((m) => [...m, success]);
    await AT.add({ id: uid(), exerciseId: extra.id ?? `${theme}-${uid()}`, date: Date.now(), success, timeMs: Date.now() - t0.current, theme, kind: 'drill', rating, hints: extra.hints ?? 0, mode: 'drill' });
    t0.current = Date.now();
  };
  return { marks, record, restart };
}

export function DrillShell({ title, back = 'train', backLabel = 'Train', marks, intro, children, right }: { title: string; back?: string; backLabel?: string; marks: boolean[]; intro?: ReactNode; children: ReactNode; right?: ReactNode }) {
  const ok = marks.filter(Boolean).length;
  // Enter (outside a text box) presses the "Next…" button: drills flow without the mouse.
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || (e.target as HTMLElement).tagName === 'INPUT') return;
      const b = [...document.querySelectorAll<HTMLButtonElement>('main button.btn-primary')].find((x) => /^(Next|Again)/.test(x.textContent?.trim() ?? '') && !x.disabled);
      if (b) { e.preventDefault(); b.click(); }
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);
  return (
    <div className="mx-auto w-full max-w-[1180px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2 px-2 sm:px-0">
        <div><a href={`#/${back}`} className="text-xs text-ink-400 hover:text-ink-200">← {backLabel}</a><h1 className="h-display text-xl sm:text-2xl">{title}</h1></div>
        <div className="flex items-center gap-3">
          {right}
          {marks.length > 0 && <div className="text-right"><div className="text-lg font-semibold tabular-nums">{ok}/{marks.length}</div><div className="flex gap-0.5 justify-end">{marks.slice(-12).map((m, i) => <span key={i} className={`h-2 w-2 rounded-full ${m ? 'bg-good' : 'bg-blunder'}`} />)}</div></div>}
        </div>
      </div>
      {intro && <div className="mb-4 px-2 sm:px-0 text-sm text-ink-300 max-w-3xl">{intro}</div>}
      {children}
    </div>
  );
}

/** Board + side panel layout used by every drill. */
export function DrillLayout({ board, side }: { board: ReactNode; side: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
      <div className="mx-auto w-full max-w-[min(100%,calc(100vh-190px))]">{board}</div>
      <div className="space-y-3 min-w-0">{side}</div>
    </div>
  );
}
export function Choice({ options, onPick, answer, picked }: { options: string[]; onPick: (o: string) => void; answer?: string; picked?: string | null }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map((o) => {
        const done = picked !== undefined && picked !== null;
        const tone = done && o === answer ? '!border-good !bg-good/15' : done && o === picked ? '!border-blunder !bg-blunder/15' : '';
        return <button key={o} disabled={done} onClick={() => onPick(o)} className={`btn !justify-start !text-left !whitespace-normal py-2.5 ${tone}`}>{o}</button>;
      })}
    </div>
  );
}
