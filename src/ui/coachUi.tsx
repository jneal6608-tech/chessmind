// Shared pieces for the coaching screens: rating pills, skill bars, the
// weakness/strength slot cards, a speak button for the voice coach.
import type { ReactNode } from 'react';
import type { Slot } from '../services/coach';
import type { SkillRating } from '../analysis/skills';
import { go } from '../services/router';
import { MiniBoard } from './MiniBoard';
import { Explained } from './Explained';
import { Icon, isIcon, type IconName } from './Icon';

export function RatingPill({ value, anchor, small }: { value: number | null; anchor: number; small?: boolean }) {
  if (value === null) return <span className="text-ink-400 tabular-nums">–</span>;
  const d = value - anchor;
  const tone = d >= 40 ? 'text-good' : d <= -40 ? 'text-blunder' : d <= -15 ? 'text-mistake' : 'text-ink-100';
  return <span className={`${small ? 'text-sm' : 'text-xl'} font-semibold tabular-nums ${tone}`}>{value}</span>;
}
export function Delta({ v, suffix = '' }: { v: number | null | undefined; suffix?: string }) {
  if (v === null || v === undefined || Math.round(v) === 0) return null;
  return <span className={`text-xs font-semibold tabular-nums ${v > 0 ? 'text-good' : 'text-blunder'}`}>{v > 0 ? '▲' : '▼'}{Math.abs(Math.round(v))}{suffix}</span>;
}

/** Horizontal bar: where a rating sits between 400 and the target, with your level marked. */
export function SkillBar({ s, anchor, target, onClick }: { s: SkillRating; anchor: number; target: number; onClick?: () => void }) {
  const lo = Math.min(400, anchor - 600), hi = Math.max(target, anchor + 300);
  const pos = (v: number) => `${Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100))}%`;
  const r = s.rating;
  return (
    <button onClick={onClick} className="group w-full text-left rounded-lg px-2 py-1.5 hover:bg-ink-800/70">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-ink-100">{s.label}</span>
        <span className="flex items-baseline gap-1.5"><Delta v={s.trend} /><RatingPill value={r} anchor={anchor} small />{r !== null && <span className="text-xs text-ink-400">±{s.deviation}</span>}</span>
      </div>
      <div className="relative mt-1 h-2 rounded-full bg-ink-700">
        {r !== null && <div className={`absolute inset-y-0 left-0 rounded-full ${r >= anchor + 40 ? 'bg-good' : r <= anchor - 40 ? 'bg-blunder' : 'bg-brass-400'}`} style={{ width: pos(r) }} />}
        <span className="absolute -top-0.5 h-3 w-0.5 bg-ink-100/80" style={{ left: pos(anchor) }} title={`Your level: ${anchor}`} />
        <span className="absolute -top-0.5 h-3 w-0.5 bg-brass-300" style={{ left: pos(target) }} title={`Target: ${target}`} />
      </div>
      {r === null && <div className="mt-0.5 text-xs text-ink-400">{s.key === 'vision' || s.key === 'imagination' ? 'Do a few drills to get a rating' : 'Not enough data yet'}</div>}
    </button>
  );
}

const KIND_ICON: Record<string, IconName> = { skill: 'stats', situation: 'spark', square: 'map', file: 'map', wing: 'map', presence: 'map', motif: 'puzzle', stretch: 'star', opening: 'book', hole: 'tree', endgame: 'king', habit: 'dna', style: 'mirror' };
/** A weak spot or a strength: what it is, how it shows, and one button to work on it. */
export function SlotCard({ s, rank, strength, anchor }: { s: Slot; rank?: number; strength?: boolean; anchor: number }) {
  const val = s.value && /^\d{3,4}$/.test(s.value) ? Number(s.value) : null;
  return (
    <div className="card flex flex-col gap-2 p-4">
      <div className="flex items-start gap-3">
        {s.squares && s.squares.length > 0 ? <div className="w-14 shrink-0"><MiniBoard coords={false} theme="green" overlay={Object.fromEntries(s.squares.map((q) => [q, strength ? 'rgba(38,194,163,.85)' : 'rgba(250,65,45,.85)']))} /></div> : <Icon name={KIND_ICON[s.kind] ?? 'target'} size={34} />}
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-ink-300">{rank !== undefined ? `${rank}. ` : ''}{s.category}</div>
          <div className="flex items-baseline justify-between gap-2"><span className="font-extrabold leading-snug text-ink-100">{s.title}</span>{s.value && (val !== null ? <RatingPill value={val} anchor={anchor} small /> : <span className="text-sm font-bold tabular-nums text-ink-200">{s.value}</span>)}</div>
        </div>
      </div>
      <p className="line-clamp-4 text-sm leading-relaxed text-ink-200"><Explained text={s.detail} /></p>
      <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
        <button className={`btn btn-sm ${strength ? '' : 'btn-primary'}`} onClick={() => go(s.action.path)}>{s.action.label}</button>
        {s.more && <button className="btn btn-sm btn-ghost" onClick={() => go(s.more!.path)}>{s.more.label}</button>}
      </div>
    </div>
  );
}

/** Read text aloud with the browser's own (free) speech. */
export function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text.replace(/\b([KQRBN])([a-h][1-8])/g, (_, p, s) => `${({ K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' } as Record<string, string>)[p]} ${s}`).replace(/x/g, ' takes ').replace(/\+/g, ' check'));
    u.rate = 1.02;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { /* no speech on this device */ }
}
export function SpeakButton({ text }: { text: string }) {
  if (typeof speechSynthesis === 'undefined') return null;
  return <button type="button" className="btn btn-ghost btn-sm !px-2" title="Read aloud" aria-label="Read aloud" onClick={() => speak(text)}><Icon name="speaker" size={20} /></button>;
}
export function Tile({ title, sub, value, onClick, icon, accent }: { title: string; sub: string; value?: ReactNode; onClick: () => void; icon?: string; accent?: boolean }) {
  return (
    <button onClick={onClick} className={`card p-3.5 text-left flex items-center gap-3 ${accent ? '!bg-ink-800 hover:!bg-ink-700' : ''}`}>
      {isIcon(icon) ? <Icon name={icon} size={36} /> : icon ? <span className="text-2xl leading-none">{icon}</span> : null}
      <span className="min-w-0 flex-1"><span className="block font-extrabold leading-tight text-ink-100">{title}</span><span className="mt-0.5 block text-xs text-ink-300 leading-snug">{sub}</span></span>
      {value !== undefined && value !== '' && <span className="text-sm font-extrabold tabular-nums text-ink-200">{value}</span>}
    </button>
  );
}
