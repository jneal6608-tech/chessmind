// One game in a list: result, opponent, opening, accuracy, review status.
import type { ReactNode } from 'react';
import type { GameRecord } from '../analysis/types';
import { fmtDate, resultFor } from './common';
import { ClassMark } from './ClassMark';
import { gameRating } from '../analysis/ratingModel';
import { shadowAgreement } from '../analysis/insights';
import { Icon, type IconName } from './Icon';
const CLASS_ICON: Record<string, IconName> = { bullet: 'bullet', blitz: 'bolt', rapid: 'rapid', daily: 'calendar', classical: 'timer' };
export function GameRow({ g, detail, status }: { g: GameRecord; /** Also show the mistakes, game rating and 2500 Shadow. */ detail?: boolean; status?: ReactNode }) {
  const r = resultFor(g.result, g.userColor);
  const acc = g.analysis?.accuracy?.[g.userColor];
  const c = g.analysis?.counts[g.userColor], sh = detail ? shadowAgreement(g) : null;
  const n = g.analysis?.moves.filter((m) => m.color === g.userColor).length ?? 0;
  return (
    <a className="row" href={`#/review/${g.id}`}>
      <Icon name={g.source === 'play' ? 'bot' : CLASS_ICON[g.timeClass ?? ''] ?? 'play'} size={26} />
      <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className={`h-3 w-3 shrink-0 rounded-sm ring-1 ring-ink-500 ${g.userColor === 'w' ? 'bg-white' : 'bg-ink-950'}`} title={`You played ${g.userColor === 'w' ? 'White' : 'Black'}`} /><span className="truncate font-bold">{g.opponent.name}{g.opponent.elo ? <span className="font-normal text-ink-300"> ({g.opponent.elo})</span> : ''}</span></span>
        <span className="block truncate text-xs text-ink-300">{g.opening?.name ?? 'Game'} · {fmtDate(g.date)}{detail ? ` · ${Math.ceil(g.moves.length / 2)} moves` : ''}</span></span>
      {detail && c && <span className="hidden items-center gap-3 text-sm font-bold tabular-nums md:flex">
        <span className="w-24 text-right text-xs font-normal text-ink-300">played like <b className="text-ink-100">{gameRating(acc!, n, g.userElo)}</b></span>
        <span className="w-20 text-right text-xs font-normal text-ink-300" title="2500 Shadow: the share of your moves a 2500 player would also play">{sh !== null ? <>shadow <b className="text-ink-100">{sh}%</b></> : ''}</span>
        {([['blunder', c.blunder], ['mistake', c.mistake + c.miss], ['inaccuracy', c.inaccuracy]] as const).map(([k, v]) => <span key={k} className="flex w-9 items-center gap-1"><ClassMark k={k} size={17} />{v}</span>)}
      </span>}
      {acc !== undefined ? <span className="w-9 text-right font-extrabold tabular-nums" title={`Your accuracy${g.siteAccuracy?.[g.userColor] ? `. Chess.com says ${g.siteAccuracy[g.userColor]!.toFixed(0)}` : ''}`}>{acc.toFixed(0)}</span> : status ?? <span className="text-xs font-bold text-brass-300">Review</span>}
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded font-extrabold text-white ${r === 'win' ? 'bg-brass-500' : r === 'loss' ? 'bg-[#e02828]' : 'bg-ink-600'}`} title={r === 'none' ? 'Unfinished' : r}>{r === 'win' ? '+' : r === 'loss' ? '−' : r === 'draw' ? '=' : '·'}</span>
    </a>
  );
}
