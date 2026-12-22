// One game in a list: result, opponent, opening, accuracy, review status.
import type { GameRecord } from '../analysis/types';
import { fmtDate, resultFor } from './common';
import { Icon, type IconName } from './Icon';
const CLASS_ICON: Record<string, IconName> = { bullet: 'bullet', blitz: 'bolt', rapid: 'rapid', daily: 'calendar', classical: 'timer' };
export function GameRow({ g, onClick }: { g: GameRecord; onClick?: () => void }) {
  const r = resultFor(g.result, g.userColor);
  const acc = g.analysis?.accuracy?.[g.userColor];
  const inner = (
    <>
      <Icon name={g.source === 'play' ? 'bot' : CLASS_ICON[g.timeClass ?? ''] ?? 'play'} size={26} />
      <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className={`h-3 w-3 shrink-0 rounded-sm ring-1 ring-ink-500 ${g.userColor === 'w' ? 'bg-white' : 'bg-ink-950'}`} title={`You played ${g.userColor === 'w' ? 'White' : 'Black'}`} /><span className="truncate font-bold">{g.opponent.name}{g.opponent.elo ? <span className="font-normal text-ink-300"> ({g.opponent.elo})</span> : ''}</span></span>
        <span className="block truncate text-xs text-ink-300">{g.opening?.name ?? 'Game'} · {fmtDate(g.date)}</span></span>
      {acc !== undefined ? <span className="text-sm font-bold tabular-nums" title="Your accuracy">{acc.toFixed(0)}</span> : <span className="text-xs font-bold text-brass-300">Review</span>}
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded font-extrabold text-white ${r === 'win' ? 'bg-brass-500' : r === 'loss' ? 'bg-[#e02828]' : 'bg-ink-600'}`} title={r === 'none' ? 'Unfinished' : r}>{r === 'win' ? '+' : r === 'loss' ? '−' : r === 'draw' ? '=' : '·'}</span>
    </>
  );
  return onClick ? <button className="row" onClick={onClick}>{inner}</button> : <a className="row" href={`#/review/${g.id}`}>{inner}</a>;
}
