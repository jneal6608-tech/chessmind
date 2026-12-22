// YOUR LINES: walk through the openings from your own games on the board, next
// to what players at your level and masters do. Also used inside each opening.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../../ui/Board';
import { BoardLayout, Panel, Page, Empty, Segmented, Spinner } from '../../ui/common';
import { Stepper } from '../../ui/Stepper';
import { Explained } from '../../ui/Explained';
import { useCoach, type CoachState } from '../../services/coach';
import type { AppData } from '../../services/data';
import type { TreeNode } from '../../analysis/repertoire';
import { fetchMasters, fetchAtLevel, ratingBuckets, speedsFor, scoreFor, ExplorerError, type Explorer } from '../../services/explorer';
import { lookupOpening } from '../../openings/identify';
import { go } from '../../services/router';

export interface ExploreParts { board: ReactNode; body: ReactNode; footer: ReactNode; actions: ReactNode }
/** Board and move lists that follow each other. `start` is where the board opens. */
export function Explore({ c, data, color, start = [], children }: { c: CoachState; data: AppData; color: 'w' | 'b'; start?: string[]; children: (p: ExploreParts) => ReactNode }) {
  const [path, setPath] = useState<string[]>(start);
  const [at, setAt] = useState(start.length); // how many of those moves are on the board
  const shown = path.slice(0, at);
  // Follow the path through your games' tree; past it there is no node.
  let node: TreeNode | null = c.trees[color];
  for (const s of shown) node = node?.children.find((x) => x.path[x.path.length - 1] === s) ?? null;
  const { fen, uci } = useMemo(() => { const ch = new Chess(); const u: string[] = []; for (const s of shown) { try { u.push(ch.move(s).lan); } catch { break; } } return { fen: ch.fen(), uci: u }; }, [shown.join(' ')]);
  const play = (san: string) => { const p = [...shown, san]; if (path[at] === san) { setAt(at + 1); return; } setPath(p); setAt(p.length); };
  const myTurn = (at % 2 === 0) === (color === 'w');
  const name = node?.name ?? lookupOpening(fen)?.name;
  const last = uci[uci.length - 1];
  const board = (
    <Board fen={fen} orientation={color === 'w' ? 'white' : 'black'} movable="both" lastMove={last ? [last.slice(0, 2), last.slice(2, 4)] : undefined} theme={data.settings.boardTheme} coords={data.settings.showCoords}
      onMove={(u) => { try { play(new Chess(fen).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { /* not legal */ } }} />
  );
  const body = (
    <div className="space-y-5">
      <div>
        <h2 className="font-extrabold">{name ?? (at ? 'Off the known paths' : 'Starting position')}</h2>
        <div className="mt-1 flex flex-wrap gap-x-1 text-sm font-bold">{path.map((s, i) => <button key={i} className={`rounded px-1 ${i + 1 === at ? 'bg-ink-600 text-white' : i < at ? 'text-ink-200 hover:text-white' : 'text-ink-400 hover:text-white'}`} onClick={() => setAt(i + 1)}>{i % 2 === 0 ? `${i / 2 + 1}. ` : ''}{s}</button>)}</div>
      </div>
      <div>
        <div className="flex items-baseline justify-between"><h2 className="font-extrabold">{myTurn ? 'Your moves here' : 'What you face here'}</h2><span className="text-xs text-ink-300">{node ? `${node.games} game${node.games === 1 ? '' : 's'}, you score ${Math.round(node.score * 100)}%` : ''}</span></div>
        <div className="mt-1">
          {(node?.children ?? []).map((ch) => {
            const san = ch.path[ch.path.length - 1], ym = node!.yourMoves[san], loss = ym ? ym.loss / ym.n : 0;
            return (
              <button key={san} onClick={() => play(san)} className="flex w-full items-center gap-2 rounded px-1.5 py-1.5 text-left text-sm hover:bg-ink-800">
                <span className="w-14 font-extrabold">{san}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-ink-700"><span className="block h-full bg-brass-400" style={{ width: `${(ch.games / Math.max(1, node!.games)) * 100}%` }} /></span>
                <span className="w-28 text-right text-xs tabular-nums text-ink-300">{ch.games} × {Math.round(ch.score * 100)}%{myTurn && ym && loss >= 5 ? <span className="font-bold text-blunder" title="Winning chance this move loses on average"> −{loss.toFixed(0)}%</span> : ''}</span>
              </button>
            );
          })}
          {!node?.children.length && <p className="text-sm text-ink-300">{node && node.games ? 'Your games go their own ways from here.' : 'You have not had this position in a game yet.'}</p>}
        </div>
      </div>
      <ExplorerPanel fen={fen} color={color} anchor={c.skills.anchor.rating} pool={c.skills.anchor.pool} faced={node ? node.children.map((x) => x.path[x.path.length - 1]) : []}
        yourMove={myTurn && node ? Object.entries(node.yourMoves).sort((a, b) => b[1].n - a[1].n)[0]?.[0] : undefined} onMove={play} uciPath={uci} sanPath={shown} />
    </div>
  );
  const footer = <Stepper at={at} max={path.length} onGo={setAt} />;
  const actions = <><button className="btn flex-1" disabled={!at} onClick={() => go(`play/moves/${encodeURIComponent(uci.join(','))}/${encodeURIComponent(shown.slice(-3).join(' '))}/${color}`)}>Play from here</button><button className="btn flex-1" onClick={() => go(`analysis/${encodeURIComponent(fen)}`)}>Analyse</button></>;
  return children({ board, body, footer, actions });
}

export function YourLines({ data }: { data: AppData }) {
  const c = useCoach(data);
  const [color, setColor] = useState<'w' | 'b'>('w');
  const [tab, setTab] = useState('explore');
  if (!c) return <Page title="Your lines" icon="tree"><Spinner /></Page>;
  const holes = c.holes.filter((h) => h.color === color), lines = c.skills.lines.filter((l) => l.color === color), A = c.skills.anchor.rating;
  const side = <div className="mb-4"><Segmented value={color} onChange={setColor} options={[{ value: 'w', label: 'As White' }, { value: 'b', label: 'As Black' }]} /></div>;
  const tabs = [{ id: 'explore', label: 'Explorer', icon: 'tree' as const }, { id: 'holes', label: `Holes (${holes.length})`, icon: 'target' as const }, { id: 'rated', label: 'Lines rated', icon: 'stats' as const }];
  return (
    <Explore key={color} c={c} data={data} color={color}>
      {(p) => <BoardLayout board={p.board} panel={(
        <Panel title="Your lines" icon="tree" back="openings" tabs={tabs} tab={tab} onTab={setTab} footer={tab === 'explore' ? p.footer : undefined} actions={tab === 'explore' ? p.actions : undefined}>
          {side}
          {tab === 'explore' && p.body}
          {tab === 'holes' && (holes.length ? <div className="-mx-1 space-y-1">{holes.slice(0, 12).map((h) => (
            <button key={h.kind + h.path.join()} className="row items-start" onClick={() => go(`openings/hole/${h.color}/${encodeURIComponent(h.uciPath.join(','))}`)}><span className="min-w-0 flex-1 text-sm"><Explained text={h.text} /></span><span className="shrink-0 text-sm font-bold text-brass-300">Fix it</span></button>
          ))}</div> : <Empty>No holes found as {color === 'w' ? 'White' : 'Black'}.</Empty>)}
          {tab === 'rated' && (lines.length ? <div>{lines.slice(0, 20).map((l) => (
            <div key={l.key} className="flex items-center justify-between gap-2 py-2 text-sm"><span className="min-w-0"><span className="block truncate font-bold">{l.label}</span><span className="text-xs text-ink-300">{l.samples} games, {Math.round((l.score ?? 0) * 100)}%</span></span><span className={`font-extrabold tabular-nums ${l.rating! >= A + 40 ? 'text-good' : l.rating! <= A - 40 ? 'text-blunder' : ''}`}>{l.rating}</span></div>
          ))}</div> : <Empty>No games as {color === 'w' ? 'White' : 'Black'} yet.</Empty>)}
        </Panel>
      )} />}
    </Explore>
  );
}

/** What masters and players at your level play here, with master games to replay. */
function ExplorerPanel({ fen, color, anchor, pool, faced, yourMove, onMove, uciPath, sanPath }: { fen: string; color: 'w' | 'b'; anchor: number; pool?: string; faced: string[]; yourMove?: string; onMove: (san: string) => void; uciPath: string[]; sanPath: string[] }) {
  const [tab, setTab] = useState<'level' | 'masters'>('level');
  const [res, setRes] = useState<Explorer | null>(null);
  const [err, setErr] = useState<ExplorerError | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let off = false;
    setBusy(true); setErr(null);
    (tab === 'masters' ? fetchMasters(fen) : fetchAtLevel(fen, anchor, pool))
      .then((r) => { if (!off) setRes(r); })
      .catch((e) => { if (!off) { setRes(null); setErr(e instanceof ExplorerError ? e : new ExplorerError(String(e), 'other')); } })
      .finally(() => { if (!off) setBusy(false); });
    return () => { off = true; };
  }, [fen, tab, anchor, pool]);
  const side = fen.split(' ')[1] as 'w' | 'b';
  const myTurn = side === color;
  const buckets = ratingBuckets(anchor);
  const levelLabel = `${buckets[0]}–${(buckets[1] ?? buckets[0]) + 199} ${speedsFor(pool).join('/')}`;
  const shown = (res?.moves ?? []).filter((m) => m.total > 0);
  const top = shown[0];
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="font-extrabold">What others play</h2><Segmented value={tab} onChange={setTab} options={[{ value: 'level', label: 'Your level' }, { value: 'masters', label: 'Masters' }]} /></div>
      <p className="text-xs text-ink-400 mb-2">{tab === 'level' ? `Lichess games of players rated ${levelLabel}: what you will actually meet.` : 'Over-the-board games of players rated 2200+.'} {res ? `${res.total.toLocaleString()} games.` : ''}</p>
      {busy && <p className="text-sm flex items-center gap-2"><Spinner /> Loading…</p>}
      {err && <p className="text-sm text-mistake">{err.message} {err.kind === 'token' && <a className="underline" href="#/settings">Settings</a>}</p>}
      {!busy && res && !shown.length && <p className="text-sm text-ink-400">No games from this position{tab === 'masters' ? ' at master level' : ' at your level'}.</p>}
      {!busy && shown.length > 0 && (
        <>
          {myTurn && yourMove && top && tab === 'masters' && top.san !== yourMove && <p className="mb-2 text-sm">Masters mostly play <b className="font-mono">{top.san}</b> here; you usually play <b className="font-mono">{yourMove}</b>.</p>}
          <div className="divide-y divide-ink-800">
            {shown.slice(0, 10).map((m) => {
              const pct = res!.total ? m.total / res!.total : 0;
              const sc = scoreFor(m, side);
              const notFaced = tab === 'level' && !myTurn && pct >= 0.08 && !faced.includes(m.san);
              return (
                <div key={m.uci} className="flex items-center gap-2 py-1.5">
                  <button className="w-16 text-left font-semibold hover:text-brass-300" onClick={() => onMove(m.san)}>{m.san}</button>
                  <span className="w-10 text-right text-xs tabular-nums text-ink-400">{Math.round(pct * 100)}%</span>
                  <span className="flex-1 flex h-2.5 overflow-hidden rounded-full" title={`White ${m.white} · draws ${m.draws} · Black ${m.black}`}>
                    <span className="bg-ink-100" style={{ width: `${(m.white / m.total) * 100}%` }} /><span className="bg-ink-500" style={{ width: `${(m.draws / m.total) * 100}%` }} /><span className="bg-ink-950 ring-1 ring-inset ring-ink-600" style={{ width: `${(m.black / m.total) * 100}%` }} />
                  </span>
                  <span className={`w-12 text-right text-xs tabular-nums ${sc >= 0.55 ? 'text-good' : sc <= 0.45 ? 'text-blunder' : 'text-ink-300'}`} title="Score for the side that plays this move">{Math.round(sc * 100)}%</span>
                  {notFaced && <a className="chip !text-[10px] text-mistake border-mistake/50 hover:border-mistake" title="Common at your level, but you haven't faced it yet: prepare" href={`#/play/moves/${encodeURIComponent([...uciPath, m.uci].join(','))}/${encodeURIComponent([...sanPath, m.san].slice(-3).join(' '))}/${color}`}>prepare</a>}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-ink-500">Tap a move to follow it. Bar: White wins / draws / Black wins. "prepare" = common at your level but not yet in your games: play it against a bot.</p>
        </>
      )}
      {tab === 'masters' && !busy && res && res.topGames.length > 0 && (
        <div className="mt-3">
          <div className="label mb-1">Guess the master's move</div>
          <div className="space-y-1">{res.topGames.slice(0, 6).map((g) => (
            <a key={g.id} href={`#/openings/guess/${g.id}/${sanPath.length}/${color}`} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-ink-800">
              <span className="truncate">{g.white.name} ({g.white.rating}) – {g.black.name} ({g.black.rating})</span>
              <span className="text-xs text-ink-400 shrink-0">{g.year ?? ''} · {g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½'}</span>
            </a>
          ))}</div>
          <p className="mt-1 text-[11px] text-ink-500">Replay a master game from this position: you guess every move of {color === 'w' ? 'White' : 'Black'}, and the coach scores your choices.</p>
        </div>
      )}
    </div>
  );
}
