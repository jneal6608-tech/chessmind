import { createContext, useContext, useRef, useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function Page({ title, subtitle, actions, icon, children }: { title: string; subtitle?: ReactNode; actions?: ReactNode; icon?: IconName; children: ReactNode }) {
  return (
    <div className="page fade-in">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="h-display flex items-center gap-2.5 text-[1.6rem] text-ink-100">{icon && <Icon name={icon} size={32} />}{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-300 max-w-2xl">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}
/** Room for board and panel side by side (same number as "wide" in index.css). */
const WIDE = '(min-width: 700px)';
export function useWide() {
  return useSyncExternalStore((f) => { const m = matchMedia(WIDE); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, () => matchMedia(WIDE).matches);
}
const CoachSlot = createContext<ReactNode>(null);
/** The Chess.com-style working screen: board (with optional bars above and below) and a panel beside it.
 *  `coach` stays in view: at the top of the panel when there is room, above the board on a phone. */
export function BoardLayout({ board, panel, above, below, coach, phoneBoard = true }: { board: ReactNode; panel: ReactNode; above?: ReactNode; below?: ReactNode; coach?: ReactNode; /** false: a phone shows only the panel. */ phoneBoard?: boolean }) {
  const wide = useWide();
  const x = (above ? 2.75 : 0) + (below ? 2.75 : 0);
  return (
    <CoachSlot.Provider value={wide ? coach : null}>
      {!wide && coach && <div className="bl-top">{coach}</div>}
      <div className={`bl fade-in ${!wide && !phoneBoard ? 'pt-3' : ''}`} style={{ '--bl-x': `calc(${x}rem + 2 * var(--gap, .75rem))` } as CSSProperties}>
        {(wide || phoneBoard) && <div className="bl-board">{above}{board}{below}</div>}
        {panel}
      </div>
    </CoachSlot.Provider>
  );
}
/** Everything longer than the coach's one line: folded away until you ask for it. */
export function More({ label = 'More', children, className = '' }: { label?: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <button className="btn btn-sm btn-ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Less' : label}<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className={open ? 'rotate-180' : ''} aria-hidden><path d="M5 9l7 7 7-7" /></svg></button>
      {open && <div className="mt-2 space-y-2">{children}</div>}
    </div>
  );
}
export interface PanelTab { id: string; label: string; icon?: IconName }
export function Panel({ title, icon, back, right, tabs, tab, onTab, footer, actions, children }: { title?: ReactNode; icon?: IconName; back?: string | (() => void); right?: ReactNode; tabs?: PanelTab[]; tab?: string; onTab?: (id: string) => void; footer?: ReactNode; /** Main buttons: under the footer on a computer, above the content on a phone. */ actions?: ReactNode; children: ReactNode }) {
  const arrow = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>;
  const coach = useContext(CoachSlot);
  return (
    <section className="bl-panel">
      {title !== undefined && (
        <div className="bl-head">
          {typeof back === 'string' && <a href={`#/${back}`} aria-label="Back" className="text-ink-400 hover:text-ink-100">{arrow}</a>}
          {typeof back === 'function' && <button onClick={back} aria-label="Back" className="text-ink-400 hover:text-ink-100">{arrow}</button>}
          {icon && <Icon name={icon} size={26} />}
          <h1 className="min-w-0 flex-1 truncate">{title}</h1>
          {right}
        </div>
      )}
      {tabs && <div className="bl-tabs" role="tablist">{tabs.map((t) => <button key={t.id} role="tab" aria-selected={t.id === tab} className="bl-tab" onClick={() => onTab?.(t.id)}>{t.icon && <Icon name={t.icon} size={20} />}<span className="truncate max-w-full">{t.label}</span></button>)}</div>}
      {coach && <div className="bl-coach">{coach}</div>}
      {actions && <div className="bl-actions">{actions}</div>}
      <div className="bl-body">{children}</div>
      {footer && <div className="bl-foot">{footer}</div>}
    </section>
  );
}
/** Name bar above or below a board. */
export function PlayerBar({ name, sub, avatar, right }: { name: ReactNode; sub?: ReactNode; avatar?: ReactNode; right?: ReactNode }) {
  return (
    <div className="pbar">
      <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded bg-ink-700">{avatar ?? <Icon name="play" size={26} />}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{name}</span>{sub && <span className="block truncate text-xs text-ink-400">{sub}</span>}</span>
      {right}
    </div>
  );
}
export function Card({ title, right, children, className = '' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-4 sm:p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-base font-extrabold text-ink-100">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}
export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone ?? 'text-ink-100'}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-400">{sub}</div>}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg bg-ink-850 p-6 text-center text-sm text-ink-300">{children}</div>;
}
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-wrap rounded-lg bg-ink-900 p-1">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1.5 text-sm font-bold transition-colors ${value === o.value ? 'bg-ink-700 text-white' : 'text-ink-300 hover:text-ink-100'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
/** An on/off switch with a label. */
export function Toggle({ on, onChange, label, sub, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={on} disabled={disabled} className="flex w-full items-center gap-3 rounded py-1.5 text-left disabled:opacity-50" onClick={() => onChange(!on)}>
      <span className="min-w-0 flex-1"><span className="block text-sm font-bold">{label}</span>{sub && <span className="block text-xs text-ink-300">{sub}</span>}</span>
      <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? 'bg-brass-500' : 'bg-ink-600'}`}><span className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-all ${on ? 'left-5' : 'left-1'}`} /></span>
    </button>
  );
}
/** Page tabs: a row under the title that scrolls sideways on a phone. */
export function Tabs({ tabs, tab, onTab }: { tabs: readonly { value: string; label: string; icon?: IconName }[]; tab: string; onTab: (v: string) => void }) {
  // On a phone the row scrolls: keep the chosen tab in view.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = ref.current, b = box?.querySelector<HTMLElement>('[aria-selected="true"]'); if (box && b) box.scrollLeft = b.offsetLeft - (box.clientWidth - b.offsetWidth) / 2; }, [tab]);
  return (
    <div ref={ref} role="tablist" className="relative scroll-thin mb-4 flex gap-1 overflow-x-auto rounded-lg bg-ink-900 p-1">
      {tabs.map((t) => <button key={t.value} role="tab" aria-selected={t.value === tab} onClick={() => onTab(t.value)} className={`flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3.5 py-2 text-sm font-bold sm:flex-1 ${t.value === tab ? 'bg-ink-700 text-white' : 'text-ink-300 hover:text-ink-100'}`}>{t.icon && <Icon name={t.icon} size={20} />}{t.label}</button>)}
    </div>
  );
}
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="flex min-h-full items-start sm:items-center justify-center p-3 sm:p-4">
        <div className="card-hi relative w-full max-w-md p-5 fade-in" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
          <button className="btn btn-ghost btn-sm absolute right-2 top-2" onClick={onClose} aria-label="Close">✕</button>
          <h3 className="h-display text-xl mb-3 pr-8">{title}</h3>
          {children}
        </div>
      </div>
    </div>
  );
}
export function Spinner({ className = '' }: { className?: string }) {
  return <span className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-ink-500 border-t-brass-400 ${className}`} />;
}
export function Bar({ value, max = 100, color = 'bg-brass-400' }: { value: number; max?: number; color?: string }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-ink-700 overflow-hidden">
      <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} />
    </div>
  );
}
export const fmtDate = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(t).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
export function resultFor(result: string, color: 'w' | 'b'): 'win' | 'loss' | 'draw' | 'none' {
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return color === 'w' ? 'win' : 'loss';
  if (result === '0-1') return color === 'b' ? 'win' : 'loss';
  return 'none';
}
export function ResultBadge({ result, color }: { result: string; color: 'w' | 'b' }) {
  const r = resultFor(result, color);
  const cls = r === 'win' ? 'bg-good/15 text-good ring-good/30' : r === 'loss' ? 'bg-blunder/15 text-blunder ring-blunder/30' : 'bg-ink-600/40 text-ink-200 ring-ink-500/40';
  return <span className={`inline-flex w-14 justify-center rounded-md px-2 py-0.5 text-xs font-bold ring-1 ${cls}`}>{r === 'none' ? '–' : r.toUpperCase()}</span>;
}
