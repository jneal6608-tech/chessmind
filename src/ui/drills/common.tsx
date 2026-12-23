// Shared drill plumbing: a page shell with score dots, and saving each answer
// as a training attempt (so the Vision / Calculation / Imagination / Language
// ratings update).
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { BoardLayout, Panel, Page } from '../common';
import { Icon, type IconName } from '../Icon';
import { CoachSays } from '../Coach';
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

interface Kind { value: string; label: string }
interface Shell { title: string; icon: IconName; back: string; marks: boolean[]; intro?: ReactNode; right?: ReactNode; kinds?: readonly Kind[]; kind?: string; onKind?: (k: string) => void; extra?: ReactNode }
const Ctx = createContext<Shell>({ title: '', icon: 'target', back: 'train', marks: [] });

/** The frame of a trainer. With `page` it is an ordinary page; otherwise DrillLayout draws board and panel. */
export function DrillShell({ children, page, back = 'train', ...rest }: Omit<Shell, 'back'> & { back?: string; page?: boolean; children: ReactNode }) {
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
  if (page) return <Page title={rest.title} icon={rest.icon} subtitle={rest.intro}>{children}</Page>;
  return <Ctx.Provider value={{ back, ...rest }}>{children}</Ctx.Provider>;
}

/** Board on the left, trainer panel on the right: which drill, what to do, the task itself, and your score. */
export function DrillLayout({ board, side }: { board: ReactNode; side: ReactNode }) {
  const c = useContext(Ctx);
  const ok = c.marks.filter(Boolean).length;
  return (
    <BoardLayout board={board} panel={
      <Panel title={c.title} icon={c.icon} back={c.back} right={<span className="flex items-center gap-2 text-sm">{c.right}{c.marks.length > 0 && <span className="font-extrabold tabular-nums" title="Right answers this session">{ok}/{c.marks.length}</span>}</span>}
        footer={c.marks.length > 0 ? <div className="flex h-5 items-center gap-1 overflow-hidden">{c.marks.slice(-14).map((m, i) => <Icon key={i} name={m ? 'check' : 'cross'} size={20} />)}</div> : undefined}>
        <div className="flex flex-col gap-4">
          {c.kinds && <div className="scroll-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 py-1 wide:flex-wrap wide:overflow-visible">{c.kinds.map((k) => <button key={k.value} aria-pressed={k.value === c.kind} onClick={() => c.onKind?.(k.value)} className={`btn btn-sm shrink-0 ${k.value === c.kind ? '!bg-ink-600 outline outline-2 outline-brass-400' : ''}`}>{k.label}</button>)}</div>}
          {c.extra}
          {c.intro && <div className="order-last wide:order-none"><CoachSays size={52}>{c.intro}</CoachSays></div>}
          <div className="space-y-2">{side}</div>
        </div>
      </Panel>} />
  );
}
export function Choice({ options, onPick, answer, picked }: { options: string[]; onPick: (o: string) => void; answer?: string; picked?: string | null }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map((o) => {
        const done = picked !== undefined && picked !== null;
        const tone = done && o === answer ? '!bg-[#5d9948] !text-white !opacity-100' : done && o === picked ? '!bg-[#c33a32] !text-white !opacity-100' : '';
        return <button key={o} disabled={done} onClick={() => onPick(o)} className={`btn !justify-start !text-left !whitespace-normal py-2.5 ${tone}`}>{o}</button>;
      })}
    </div>
  );
}
