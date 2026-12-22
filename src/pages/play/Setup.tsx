// Before a game: pick a bot, or a nemesis that steers into your worst openings, and the settings.
import { useState } from 'react';
import type { Color } from 'chess.js';
import { BoardLayout, Panel, PlayerBar, Segmented, Empty, Toggle } from '../../ui/common';
import { MiniBoard } from '../../ui/MiniBoard';
import { BotFace } from '../../ui/BotFace';
import { CoachAvatar } from '../../ui/Coach';
import { Icon } from '../../ui/Icon';
import { LEVELS, PERSONALITIES, levelById, type Level } from '../../engine/opponent';
import { START_FEN } from '../../chess/util';
import { go } from '../../services/router';
import type { BookLine } from '../../openings/lines';
import type { Hole } from '../../analysis/repertoire';
import type { AppData } from '../../services/data';

export interface Setup { levelId: string; personality: string; color: 'w' | 'b' | 'random'; tc: string; takebacks: boolean; masterMs: number; coach?: boolean; blind?: 0 | 1 | 2 | 3 }
export const TCS: { id: string; label: string; base: number; inc: number }[] = [
  { id: 'none', label: 'No clock', base: 0, inc: 0 },
  { id: '10+0', label: '10 min', base: 600000, inc: 0 },
  { id: '15+10', label: '15 | 10', base: 900000, inc: 10000 },
  { id: '30+0', label: '30 min', base: 1800000, inc: 0 },
];
export const DEFAULT_SETUP: Setup = { levelId: 'l4', personality: 'balanced', color: 'random', tc: '15+10', takebacks: true, masterMs: 1500, coach: true, blind: 0 };
export const numberedLine = (san: string[]) => san.map((x, i) => `${i % 2 === 0 ? `${i / 2 + 1}. ` : ''}${x}`).join(' ');
export const nemesisPath = (h: Hole) => `play/moves/${encodeURIComponent(h.uciPath.join(','))}/${encodeURIComponent(h.path.slice(-3).join(' '))}/${h.color}`;

export function SetupScreen({ data, setup, setSetup, rec, line, from, holes, startTab, onStart }: {
  data: AppData | null; setup: Setup; setSetup: (s: Setup) => void; rec: Level | null; line?: BookLine & { fen: string };
  from?: { fen: string; elo?: number; color?: Color }; holes: Hole[]; startTab: 'bots' | 'nemesis'; onStart: () => void;
}) {
  const [tab, setTab] = useState<string>(startTab);
  const [sel, setSel] = useState(0);
  const seen = new Set<string>();
  const nemesis = [...holes.filter((h) => h.kind === 'bad_score'), ...holes.filter((h) => h.kind !== 'bad_score')].filter((h) => { const k = h.color + h.uciPath.join(); return h.uciPath.length >= 2 && !seen.has(k) && !!seen.add(k); }).slice(0, 12);
  const isNemesis = tab === 'nemesis' && !line && !from;
  const hole = isNemesis ? nemesis[sel] : undefined;
  const level = levelById(setup.levelId), pers = PERSONALITIES.find((p) => p.id === setup.personality)!;
  const color: Color = from?.color ?? line?.color ?? hole?.color ?? (setup.color === 'b' ? 'b' : 'w');
  const fen = from?.fen ?? line?.fen ?? hole?.fen ?? START_FEN;
  const fromLine = !!line?.id.startsWith('moves-');
  const title = from ? 'Play from here' : line ? (fromLine ? 'Nemesis bot' : 'Practise a line') : 'Play';
  return (
    <BoardLayout phoneBoard={!!(line || from)}
      above={<PlayerBar name={isNemesis || fromLine ? `Nemesis (${level.elo})` : `${level.name} (${level.elo})`} sub={isNemesis || fromLine ? 'Knows the openings that beat you' : pers.name} avatar={<BotFace level={setup.levelId} style={setup.personality} nemesis={isNemesis || fromLine} size={36} />} />}
      below={<PlayerBar name={`${data?.settings.playerName || 'You'}${data ? ` (${data.strength.rating})` : ''}`} avatar={<CoachAvatar size={34} mood="cool" />} />}
      board={<MiniBoard fen={fen} orientation={color === 'b' ? 'black' : 'white'} theme={data?.settings.boardTheme} coords />}
      panel={
        <Panel title={title} icon={from ? 'retry' : isNemesis || fromLine ? 'nemesis' : 'play'} back={line || from ? () => history.back() : undefined}
          tabs={[{ id: 'bots', label: 'Bots', icon: 'bot' }, ...(line || from ? [] : [{ id: 'nemesis', label: 'Nemesis', icon: 'nemesis' as const }]), { id: 'options', label: 'Settings', icon: 'sliders' }]} tab={tab} onTab={setTab}
          footer={isNemesis && !hole ? undefined : <button className="btn btn-primary btn-lg w-full" onClick={() => (hole ? go(`${nemesisPath(hole)}/start`) : onStart())}>Play</button>}>
          {tab === 'bots' && <>
            {from && <p className="mb-4 rounded-lg bg-ink-900 p-3 text-sm text-ink-200">Your game starts again from the moment it went wrong{from.elo ? `, against a bot close to your opponent's rating (${from.elo})` : ''}. Find the better move and win it this time.</p>}
            {line && <div className="mb-4 rounded-lg bg-ink-900 p-3 text-sm text-ink-200"><b className="block text-ink-100">{line.name}, as {line.color === 'w' ? 'White' : 'Black'}</b><span className="mt-1 block text-xs text-ink-300">{numberedLine(line.san)}</span><span className="mt-2 block">The bot plays its side of this line, then carries on as a normal game. If you leave the line, you'll see where and why the book move is better.</span></div>}
            <div className="mb-4 flex items-center gap-3">
              <BotFace level={setup.levelId} style={setup.personality} size={76} />
              <div className="coach-bubble relative flex-1 rounded-lg bg-white px-3.5 py-2.5 text-sm text-[#312e2b]"><b>{level.name}, {level.elo}.</b> {level.blurb} {pers.id !== 'balanced' && pers.blurb}</div>
            </div>
            <h2 className="mb-2 text-sm font-extrabold">Strength</h2>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-4 xl:grid-cols-5">
              {LEVELS.map((l) => (
                <button key={l.id} aria-pressed={setup.levelId === l.id} onClick={() => setSetup({ ...setup, levelId: l.id })} className={`flex flex-col items-center rounded-lg p-1.5 text-center ${setup.levelId === l.id ? 'bg-ink-700 ring-2 ring-brass-400' : 'hover:bg-ink-800'}`}>
                  <BotFace level={l.id} style={setup.personality} size={54} />
                  <span className="mt-1 text-xs font-bold leading-tight">{l.name}</span><span className="text-xs tabular-nums text-ink-300">{l.elo}</span>
                </button>
              ))}
            </div>
            {rec && rec.id !== setup.levelId && <button className="btn btn-sm mt-3 w-full" onClick={() => setSetup({ ...setup, levelId: rec.id })}><Icon name="target" size={18} />Best match for you: {rec.name} ({rec.elo})</button>}
            <h2 className="mb-2 mt-5 text-sm font-extrabold">Playing style</h2>
            <div className="flex flex-wrap gap-1.5">{PERSONALITIES.map((p) => <button key={p.id} aria-pressed={setup.personality === p.id} title={p.blurb} onClick={() => setSetup({ ...setup, personality: p.id })} className={`btn btn-sm ${setup.personality === p.id ? 'outline outline-2 outline-brass-400' : ''}`}>{p.name}</button>)}</div>
            <p className="mt-5 text-xs text-ink-300">Bot ratings are a guide, not exact. To play people, use <a className="underline" href="https://www.chess.com/play/online" target="_blank" rel="noreferrer">Chess.com</a>: those games are pulled in and reviewed here.</p>
          </>}
          {tab === 'nemesis' && (nemesis.length ? <>
            <p className="mb-3 text-sm text-ink-200">These bots play straight into the openings where you do worst, then fight on at {level.name} strength ({level.elo}). Pick one.</p>
            <div className="-mx-1 space-y-1">{nemesis.map((h, i) => (
              <button key={h.uciPath.join() + h.color} aria-pressed={i === sel} onClick={() => setSel(i)} className={`row ${i === sel ? '!bg-ink-700' : ''}`}>
                <span className="w-16 shrink-0"><MiniBoard fen={h.fen} orientation={h.color === 'b' ? 'black' : 'white'} coords={false} theme={data?.settings.boardTheme} /></span>
                <span className="min-w-0 flex-1"><span className="line-clamp-2 text-sm font-bold">{numberedLine(h.path)}</span><span className="line-clamp-2 text-xs text-ink-300">As {h.color === 'w' ? 'White' : 'Black'}, {Math.round(h.games)} game{Math.round(h.games) === 1 ? '' : 's'}. {h.text}</span></span>
              </button>
            ))}</div>
          </> : <Empty>Nemesis bots are built from your own games. Once you have a few reviewed games in the same opening, they appear here. <a className="font-bold text-brass-300" href="#/today">Connect Chess.com</a></Empty>)}
          {tab === 'options' && <div className="space-y-5">
            {!line && !from && <div><h2 className="mb-2 text-sm font-extrabold">I play as</h2><Segmented value={setup.color} onChange={(v) => setSetup({ ...setup, color: v })} options={[{ value: 'w', label: 'White' }, { value: 'random', label: 'Random' }, { value: 'b', label: 'Black' }]} /></div>}
            <div><h2 className="mb-2 text-sm font-extrabold">Time control</h2><Segmented value={setup.tc} onChange={(v) => setSetup({ ...setup, tc: v })} options={TCS.map((t) => ({ value: t.id, label: t.label }))} /></div>
            {level.movetime && <div><h2 className="mb-2 text-sm font-extrabold">Bot thinking time</h2><Segmented value={String(setup.masterMs)} onChange={(v) => setSetup({ ...setup, masterMs: Number(v) })} options={[500, 1500, 3000, 6000].map((ms) => ({ value: String(ms), label: `${ms / 1000}s` }))} /></div>}
            <div className="space-y-2">
              <Toggle on={!!setup.coach} onChange={(v) => setSetup({ ...setup, coach: v })} label="Coach" sub="Grades every move as you play, warns you of threats and lets you retry" />
              <Toggle on={setup.takebacks} onChange={(v) => setSetup({ ...setup, takebacks: v })} label="Takebacks" sub="Taking moves back makes a win count less towards your rating here" />
            </div>
            <div><h2 className="mb-2 text-sm font-extrabold">Blindfold</h2><Segmented value={String(setup.blind ?? 0)} onChange={(v) => setSetup({ ...setup, blind: Number(v) as 0 | 1 | 2 | 3 })} options={[{ value: '0', label: 'Off' }, { value: '1', label: 'Faded' }, { value: '2', label: 'Kings only' }, { value: '3', label: 'No pieces' }]} /></div>
          </div>}
        </Panel>
      } />
  );
}
