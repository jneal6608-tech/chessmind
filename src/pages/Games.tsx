// GAMES: every game you played (synced from Chess.com, imported, or played
// here), with accuracy, estimated game rating and 2500-Shadow score. Sync and
// import live here too.
import { useEffect, useState } from 'react';
import { Page, Empty, Spinner, ResultBadge, fmtDate, Modal, Segmented } from '../ui/common';
import { useAppData } from '../services/data';
import { subscribeQueue, analyzeSoon, etaText, type QueueStatus } from '../services/analysisQueue';
import { games as G } from '../store/db';
import { saveSettings } from '../store/settings';
import { splitPgn, parseGame, fetchLichess, exportPgn, download, sameGame } from '../services/importer';
import { syncChessCom, subscribeSync, getSyncState, type SyncStatus } from '../sync/session';
import type { SyncState } from '../sync/chesscom';
import { gameRating } from '../analysis/ratingModel';
import { shadowAgreement } from '../analysis/insights';
import { scoreFor } from '../analysis/strength';

export function GamesPage() {
  const [data] = useAppData();
  const [q, setQ] = useState<QueueStatus | null>(null);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [st, setSt] = useState<SyncState | undefined>();
  const [importOpen, setImportOpen] = useState(false);
  const [tc, setTc] = useState<string>('all');
  const [res, setRes] = useState<string>('all');
  const [q2, setQ2] = useState('');
  useEffect(() => { analyzeSoon(); const a = subscribeQueue(setQ), b = subscribeSync(setSync); return () => { a(); b(); }; }, []);
  useEffect(() => { getSyncState().then(setSt); }, [sync?.at, data]);
  if (!data) return <Page title="Games"><Spinner /></Page>;
  const classes = [...new Set(data.games.map((g) => g.timeClass ?? (g.source === 'play' ? 'bots' : 'other')))];
  const list = data.games.slice().reverse()
    .filter((g) => tc === 'all' || (g.timeClass ?? (g.source === 'play' ? 'bots' : 'other')) === tc)
    .filter((g) => res === 'all' || (res === 'win' ? scoreFor(g) === 1 : res === 'loss' ? scoreFor(g) === 0 : scoreFor(g) === 0.5))
    .filter((g) => !q2.trim() || `${g.opponent.name} ${g.opening?.name ?? ''} ${g.opening?.eco ?? ''}`.toLowerCase().includes(q2.trim().toLowerCase()));
  const user = data.settings.chesscomUser;
  return (
    <Page title="Games" subtitle={user ? <>Synced with Chess.com as <b className="text-ink-100">{user}</b>{st?.lastSyncAt ? ` · last checked ${fmtDate(st.lastSyncAt)} ${new Date(st.lastSyncAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : ''}. New games are pulled in every time you open the app.</> : 'Connect Chess.com in Settings (or on Today) and your games arrive automatically.'}
      actions={<>
        {user && <button className="btn btn-primary" disabled={sync?.running} onClick={() => syncChessCom()}>{sync?.running ? <><Spinner /> Syncing</> : '↻ Sync now'}</button>}
        <button className="btn" onClick={() => setImportOpen(true)}>Import</button>
        <button className="btn" disabled={!data.games.length} onClick={() => download(`chessmind-games-${new Date().toISOString().slice(0, 10)}.pgn`, exportPgn(data.games))}>Export PGN</button>
      </>}>
      {sync?.message && !sync.running && <div className={`mb-3 text-sm ${sync.error ? 'text-mistake' : 'text-ink-300'}`}>{sync.message}</div>}
      {q?.gameId && <div className="mb-4 card p-3 flex items-center gap-3 text-sm"><Spinner /> {q.paused ? 'Analysis paused while you play.' : <>Analysing ({q.done}/{q.total} positions){q.pending > 1 ? ` · ${q.pending - 1} more queued` : ''}{etaText(q.etaMs) ? ` · ${etaText(q.etaMs)}` : ''}</>}</div>}
      {q?.error && <div className="mb-4 card p-3 text-sm text-blunder">{q.error} <button className="btn btn-sm ml-2" onClick={() => analyzeSoon()}>Retry</button></div>}
      <div className="mb-3 flex flex-wrap gap-2">
        <Segmented value={tc} onChange={setTc} options={[{ value: 'all', label: 'All' }, ...classes.map((c) => ({ value: c, label: c[0].toUpperCase() + c.slice(1) }))]} />
        <Segmented value={res} onChange={setRes} options={[{ value: 'all', label: 'Any result' }, { value: 'win', label: 'Wins' }, { value: 'loss', label: 'Losses' }, { value: 'draw', label: 'Draws' }]} />
        <input className="input !w-56" placeholder="Search opponent or opening" value={q2} onChange={(e) => setQ2(e.target.value)} />
        <span className="self-center text-xs text-ink-400">{list.length} game{list.length === 1 ? '' : 's'}</span>
      </div>
      {!list.length ? <Empty>No games here yet. <a className="text-brass-300 underline" href="#/play">Play a game</a> or connect Chess.com.</Empty> : (
        <div className="card divide-y divide-ink-700 overflow-hidden">
          {list.map((g) => {
            const a = g.analysis, c = a?.counts[g.userColor];
            const n = a?.moves.filter((m) => m.color === g.userColor).length ?? 0;
            const sh = shadowAgreement(g);
            return (
              <a key={g.id} href={`#/review/${g.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-ink-800/70 transition-colors">
                <ResultBadge result={g.result} color={g.userColor} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{g.userColor === 'w' ? 'White' : 'Black'} vs {g.opponent.name}{g.opponent.elo ? <span className="text-ink-400"> ({g.opponent.elo})</span> : null}</div>
                  <div className="truncate text-xs text-ink-400">{fmtDate(g.date)} · {g.timeClass ?? (g.source === 'play' ? 'vs bot' : 'imported')} · {g.opening?.name ?? 'Unknown opening'} · {Math.ceil(g.moves.length / 2)} moves</div>
                </div>
                {a && c ? (
                  <div className="flex items-center gap-3 text-xs tabular-nums">
                    <span className="text-right"><span className="block text-ink-100 font-semibold text-sm">{a.accuracy[g.userColor].toFixed(0)}%{g.siteAccuracy?.[g.userColor] ? <span className="text-ink-500 font-normal" title="Chess.com's own accuracy for this game"> · Chess.com {g.siteAccuracy[g.userColor]!.toFixed(0)}</span> : null}</span>
                      <span className="block text-ink-400">plays like {gameRating(a.accuracy[g.userColor], n, g.userElo)}{sh !== null ? ` · shadow ${sh}%` : ''}</span></span>
                    <span className="cls-blunder">{c.blunder}??</span><span className="cls-mistake">{c.mistake + c.miss}?</span><span className="cls-inaccuracy">{c.inaccuracy}?!</span>
                  </div>
                ) : <span className="text-xs text-ink-400 flex items-center gap-2">{q?.gameId === g.id ? <><Spinner /> analysing</> : 'queued'}</span>}
              </a>
            );
          })}
        </div>
      )}
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
    </Page>
  );
}

function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [data] = useAppData();
  const [tab, setTab] = useState<'chesscom' | 'lichess' | 'pgn'>('chesscom');
  const [text, setText] = useState('');
  const [user, setUser] = useState('');
  const [color, setColor] = useState<'w' | 'b'>('w');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  async function importText(pgnText: string, extraNames: string[] = []) {
    const names = [data!.settings.playerName, ...data!.settings.aliases, ...extraNames];
    const parts = splitPgn(pgnText);
    if (!parts.length) { setMsg('No games found in that text.'); return; }
    let added = 0, skipped = 0, failed = 0, unknownColor = 0;
    for (const p of parts) {
      try {
        const pg = parseGame(p, names, color);
        if (pg.rec.moves.length < 2) { failed++; continue; }
        if (!pg.colorKnown) unknownColor++;
        if (data!.games.some((g) => sameGame(g, pg.rec))) { skipped++; continue; }
        await G.put(pg.rec);
        added++;
      } catch { failed++; }
    }
    if (extraNames.length) await saveSettings({ aliases: [...new Set([...data!.settings.aliases, ...extraNames])] });
    setMsg(`Imported ${added} game${added === 1 ? '' : 's'}${skipped ? `, ${skipped} already present` : ''}${failed ? `, ${failed} could not be read` : ''}.${unknownColor ? ` In ${unknownColor} game(s) your name was not in the headers, so you were taken to be ${color === 'w' ? 'White' : 'Black'}.` : ''} Analysis has started.`);
    analyzeSoon();
  }
  async function go() {
    if (!user.trim()) return;
    setBusy(true); setMsg('');
    try {
      if (tab === 'lichess') await importText(await fetchLichess(user.trim(), 40), [user.trim()]);
      else {
        await saveSettings({ chesscomUser: user.trim(), autoSync: true });
        const added = await syncChessCom(user.trim());
        setMsg(`Connected. ${added.length} new game${added.length === 1 ? '' : 's'} imported; from now on new games sync every time you open ChessMind.`);
      }
    } catch (e) {
      setMsg(e instanceof TypeError ? 'Could not reach the site (offline, or blocked by your network). You can still paste a PGN export.' : (e as Error).message);
    } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Add games">
      <div className="space-y-3">
        <Segmented value={tab} onChange={(v) => { setTab(v); setMsg(''); }} options={[{ value: 'chesscom', label: 'Chess.com' }, { value: 'lichess', label: 'Lichess' }, { value: 'pgn', label: 'PGN' }]} />
        {tab === 'pgn' ? (
          <>
            <textarea className="input h-40 font-mono text-xs" placeholder="Paste one or more games in PGN format…" value={text} onChange={(e) => setText(e.target.value)} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="btn btn-sm cursor-pointer">Choose file…<input type="file" accept=".pgn,.txt" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} /></label>
              <div className="flex items-center gap-2 text-xs text-ink-300">If your name isn't in the headers, I played
                <select className="input !w-auto !py-1" value={color} onChange={(e) => setColor(e.target.value as 'w' | 'b')}><option value="w">White</option><option value="b">Black</option></select></div>
            </div>
            <button className="btn btn-primary w-full" disabled={!text.trim() || busy} onClick={async () => { setBusy(true); await importText(text); setBusy(false); }}>Import</button>
          </>
        ) : (
          <>
            <input className="input" placeholder={`${tab === 'lichess' ? 'Lichess' : 'Chess.com'} username`} value={user} onChange={(e) => setUser(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} autoCapitalize="none" autoCorrect="off" />
            <p className="text-xs text-ink-400">{tab === 'chesscom' ? 'Imports your recent games and keeps syncing new ones automatically (public data, no login, free).' : 'Fetches your 40 most recent games from lichess.org (public data, no login).'}</p>
            <button className="btn btn-primary w-full" disabled={busy || !user.trim()} onClick={go}>{busy ? <Spinner /> : tab === 'chesscom' ? 'Connect and sync' : 'Fetch games'}</button>
          </>
        )}
        {msg && <p className="text-sm text-ink-200">{msg}</p>}
      </div>
    </Modal>
  );
}
