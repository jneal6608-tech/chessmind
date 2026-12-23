import { useEffect, useState } from 'react';
import { Page, Card, Segmented, Tabs, Toggle, Modal, Spinner } from '../ui/common';
import { useAppData } from '../services/data';
import { saveSettings, apiKey, clearSettingsCache, type Settings } from '../store/settings';
import { exportAll, importAll, wipeAll, kv } from '../store/db';
import { reanalyzeAll } from '../services/analysisQueue';
import { download, exportPgn } from '../services/importer';
import { setSound } from '../services/sound';
import { Board, boardPrefs } from '../ui/Board';
import { syncChessCom, subscribeSync, type SyncStatus } from '../sync/session';
import { setAnalysisFlavor, fullEngineAvailable } from '../engine/browser';
import { offlineWords, saveForOffline, subscribeOffline, type OfflineState } from '../services/offline';

const TABS = [{ value: 'account', label: 'Account', icon: 'play' }, { value: 'board', label: 'Board', icon: 'map' }, { value: 'coach', label: 'Coach and engine', icon: 'bot' }, { value: 'data', label: 'Your data', icon: 'devices' }] as const;

export function SettingsPage() {
  const [tab, setTab] = useState<string>('account');
  const [data] = useAppData();
  const [s, setS] = useState<Settings | null>(null);
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [msg, setMsg] = useState('');
  const [wipe, setWipe] = useState(false);
  useEffect(() => { if (data && !s) setS(data.settings); }, [data]);
  useEffect(() => { apiKey.get().then((k) => setHasKey(!!k)); fullEngineAvailable().then(setFull); return subscribeSync(setSyncSt); }, []);
  const [full, setFull] = useState(false);
  const [tok, setTok] = useState('');
  const [hasToken, setHasToken] = useState(false);
  useEffect(() => { kv.get<string>('lichessToken').then((t) => setHasToken(!!t)); }, []);
  const [off, setOff] = useState<OfflineState | null>(null);
  useEffect(() => { saveForOffline(); return subscribeOffline(setOff); }, []);
  const [store, setStore] = useState<{ used: number; persisted: boolean } | null>(null);
  useEffect(() => { (async () => { try { const e = await navigator.storage?.estimate?.(); const p = await navigator.storage?.persisted?.(); if (e) setStore({ used: e.usage ?? 0, persisted: !!p }); } catch { /* unsupported */ } })(); }, []);
  const [sync, setSyncSt] = useState<SyncStatus | null>(null);
  if (!s || !data) return <Page title="Settings"><Spinner /></Page>;
  const upd = async (p: Partial<Settings>) => { const n = await saveSettings(p); setS({ ...n }); if ('sound' in p) setSound(!!p.sound); };
  return (
    <Page title="Settings" icon="settings">
      <Tabs tabs={TABS} tab={tab} onTab={setTab} />
      <div className="max-w-3xl space-y-4">
        {tab === 'account' && <Card title="Chess.com">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_auto] items-start">
            <label className="block"><span className="label block">Chess.com username</span>
              <input className="input mt-1" defaultValue={s.chesscomUser} placeholder="your username" autoCapitalize="none" autoCorrect="off" onBlur={(e) => { if (e.target.value.trim() !== s.chesscomUser) void upd({ chesscomUser: e.target.value.trim() }); }} />
              <span className="mt-1 block text-xs text-ink-300">Public data only, no password. Every time you open ChessMind, games you played since your last visit are imported and analysed.</span></label>
            <button className="btn btn-primary md:mt-6" disabled={!s.chesscomUser || sync?.running} onClick={() => syncChessCom()}>{sync?.running ? <><Spinner /> Syncing</> : 'Sync now'}</button>
          </div>
          <Toggle on={!!(s.autoSync)} onChange={(v) => upd({ autoSync: v })} label="Sync automatically when the app opens" />
          {sync?.message && <p className={`mt-2 text-sm ${sync.error ? 'text-mistake' : 'text-ink-300'}`}>{sync.message}</p>}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block"><span className="label block">Target rating</span><input className="input mt-1 !w-32" inputMode="numeric" value={s.targetRating} onChange={(e) => upd({ targetRating: Number(e.target.value.replace(/\D/g, '')) || 2500 })} />
              <span className="text-xs text-ink-300 block">Milestones on the way (1800, 2000, 2200) are shown on Home.</span></label>
            <div><span className="label block">Rate my skills against</span><div className="mt-1"><Segmented value={s.ratingPool} onChange={(v) => upd({ ratingPool: v })} options={[{ value: 'auto', label: 'Most played' }, { value: 'rapid', label: 'Rapid' }, { value: 'blitz', label: 'Blitz' }, { value: 'bullet', label: 'Bullet' }]} /></div>
              <span className="mt-1 block text-xs text-ink-300">Your skill ratings are anchored to this Chess.com rating.</span></div>
          </div>
        </Card>}
        {tab === 'account' && <Card title="You">
          <div className="space-y-3">
            <label className="block"><span className="label block">Display name</span><input className="input mt-1" value={s.playerName} onChange={(e) => upd({ playerName: e.target.value })} /></label>
            <label className="block"><span className="label block">Usernames on other sites (comma separated)</span><input className="input mt-1" defaultValue={s.aliases.join(', ')} onBlur={(e) => upd({ aliases: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="e.g. mylichessname, mychesscomname" />
              <span className="mt-1 block text-xs text-ink-300">Used to tell which colour you played in imported games.</span></label>
            <label className="block"><span className="label block">Starting rating for the estimate</span><input className="input mt-1 !w-32" inputMode="numeric" value={s.startingElo} onChange={(e) => upd({ startingElo: Number(e.target.value.replace(/\D/g, '')) || 1250 })} />
              <span className="text-xs text-ink-300 block">Your estimate starts here and moves with results against ChessMind opponents.</span></label>
            <div><span className="label block">Coach explanations</span><div className="mt-1"><Segmented value={s.coachLevel} onChange={(v) => upd({ coachLevel: v })} options={[{ value: 'auto', label: 'Auto' }, { value: 'beginner', label: 'Simple' }, { value: 'intermediate', label: 'Club' }, { value: 'advanced', label: 'Advanced' }]} /></div>
              <span className="mt-1 block text-xs text-ink-300">Auto: simple below ~1450, more detail as your estimate rises.</span></div>
          </div>
        </Card>}
        {tab === 'board' && <Card title="Board">
          <div className="grid grid-cols-1 gap-5 items-start sm:grid-cols-[minmax(0,1fr)_240px]">
            <div className="space-y-3">
              <div><span className="label block">Theme</span><div className="mt-1"><Segmented value={s.boardTheme} onChange={(v) => upd({ boardTheme: v })} options={[{ value: 'walnut', label: 'Walnut' }, { value: 'slate', label: 'Slate' }, { value: 'green', label: 'Green' }, { value: 'marble', label: 'Marble' }]} /></div></div>
              {s.showCoords && <div><span className="label block">Coordinates</span><div className="mt-1"><Segmented value={s.coordsPlace} onChange={(v) => { boardPrefs.coords = v; void upd({ coordsPlace: v }); }} options={[{ value: 'inside', label: 'Inside the board' }, { value: 'outside', label: 'Outside' }]} /></div></div>}
              {([['showCoords', 'Show coordinates'], ['animation', 'Animate moves'], ['sound', 'Move sounds']] as const).map(([k, l]) => (
                <Toggle key={k} on={!!(s[k])} onChange={(v) => upd({ [k]: v })} label={l} />
              ))}
            </div>
            <Board key={s.coordsPlace} fen="r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3" movable="none" theme={s.boardTheme} coords={s.showCoords} />
          </div>
        </Card>}
        {tab === 'coach' && <Card title="Analysis">
          <div className="space-y-3">
            <div><span className="label block">Review depth</span><div className="mt-1"><Segmented value={String(s.analysisDepth)} onChange={(v) => upd({ analysisDepth: Number(v) })} options={[{ value: '10', label: 'Fast (10)' }, { value: '12', label: 'Standard (12)' }, { value: '14', label: 'Deep (14)' }, { value: '16', label: 'Deepest (16)' }]} /></div>
              <span className="mt-1 block text-xs text-ink-300">Higher depth is more reliable but slower, especially on Chromebooks. Changing it does not re-analyse old games.</span></div>
            <Toggle on={!!(s.autoAnalyze)} onChange={(v) => upd({ autoAnalyze: v })} label="Analyse games automatically when they finish" />
            <div><span className="label block">Engine for game reviews</span><div className="mt-1"><Segmented value={s.engine} onChange={(v) => { if (v === 'full' && !full) return; void upd({ engine: v }); setAnalysisFlavor(v); }} options={[{ value: 'lite', label: 'Stockfish 19 lite' }, { value: 'full', label: full ? 'Stockfish 19 full' : 'Full (not installed)' }]} /></div>
              <span className="mt-1 block text-xs text-ink-300">Chess.com's Game Review also runs on Stockfish. Lite (2 MB, smaller network) is right for phones; the full build (99 MB, full NNUE network) is stronger and suits laptops. {full ? 'Installed on this site.' : 'To add it, build with FULL_ENGINE=1 (see README).'}</span></div>
            <button className="btn btn-sm" onClick={async () => { await reanalyzeAll(); setMsg('Re-analysis started: every game is reviewed again with the current engine and depth. Old reviews stay visible until each is replaced.'); }}>Re-analyse all games with these settings</button>
            {msg && <p className="text-xs text-ink-300">{msg}</p>}
            <Toggle on={!!(s.voice)} onChange={(v) => upd({ voice: v })} label="Voice coach: read review comments aloud" />
          </div>
        </Card>}
        {tab === 'coach' && <Card title="Opening database (optional)">
          <p className="text-sm text-ink-300">Master games and "what players at your level play" come from the free Lichess opening explorer. If Lichess asks for it, paste a free personal token here (on lichess.org, under Preferences, API access tokens; no permissions needed). You don't need to play on Lichess.</p>
          <div className="mt-3 flex gap-2"><input type="password" className="input" placeholder={hasToken ? 'Saved' : 'lip_'} value={tok} onChange={(e) => setTok(e.target.value)} />
            <button className="btn" disabled={!tok} onClick={async () => { await kv.set('lichessToken', tok.trim()); setTok(''); setHasToken(true); }}>Save</button>
            {hasToken && <button className="btn" onClick={async () => { await kv.set('lichessToken', ''); setHasToken(false); }}>Remove</button>}</div>
          <p className="mt-2 text-xs text-ink-300">Stored only on this device, never in backups, sent only to the Lichess explorer.</p>
        </Card>}
        {tab === 'coach' && <Card title="Claude coach (optional)">
          <p className="text-sm text-ink-300">Everything in ChessMind works without this. With an Anthropic API key, the coach can hold a free conversation about positions; it must base every evaluation on the Stockfish engine running in your browser.</p>
          <p className="mt-2 text-xs text-ink-300">The key is stored only in this browser (IndexedDB), is never included in exports, and is sent only to api.anthropic.com. Usage is billed to your Anthropic account. Anyone with access to this browser profile could read it.</p>
          <div className="mt-3 flex gap-2"><input type="password" className="input" placeholder={hasKey ? 'Saved' : 'sk-ant-'} value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn" disabled={!key} onClick={async () => { await apiKey.set(key.trim()); setKey(''); setHasKey(true); await upd({ aiEnabled: true }); }}>Save</button>
            {hasKey && <button className="btn" onClick={async () => { await apiKey.set(''); setHasKey(false); await upd({ aiEnabled: false }); }}>Remove</button>}</div>
          <Toggle disabled={!hasKey} on={!!(s.aiEnabled && hasKey)} onChange={(v) => upd({ aiEnabled: v })} label="Use Claude in the coach" />
          <label className="mt-2 block"><span className="label block">Model</span><input className="input mt-1" value={s.aiModel} onChange={(e) => upd({ aiModel: e.target.value })} /></label>
        </Card>}
        {tab === 'data' && <Card title="Offline">
          <p className="text-sm text-ink-200">{'serviceWorker' in navigator ? offlineWords(off, navigator.onLine) : 'This browser cannot save the app for offline use.'}</p>
          {off && off.have < off.total && <><div className="mt-2 h-2 overflow-hidden rounded bg-ink-900"><div className="h-full bg-good" style={{ width: `${(100 * off.have) / off.total}%` }} /></div><button className="btn btn-sm mt-3" disabled={!navigator.onLine} onClick={saveForOffline}>Save everything now</button></>}
          <p className="mt-2 text-xs text-ink-300">Videos, the opening explorer and new Chess.com games still need a connection. On a phone, add ChessMind to your Home Screen so the browser keeps it.</p>
        </Card>}
        {tab === 'data' && <Card title="Your data">
          <p className="text-sm text-ink-300">Everything is stored in this browser (IndexedDB) and survives restarts. Export a backup regularly, especially before clearing browser data or switching devices.</p>
          {store && <p className="mt-1 text-xs text-ink-300">Using {(store.used / 1048576).toFixed(1)} MB on this device, {store.persisted ? 'protected from automatic clean-up' : 'the browser may clear it if space runs low (add ChessMind to your Home Screen on iPhone)'}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn" onClick={async () => { download(`chessmind-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportAll(), 'application/json'); await kv.set('lastBackup', Date.now()); setMsg('Backup saved. Keep it somewhere safe (Files, iCloud, Drive).'); }}>Export full backup (JSON)</button>
            <label className="btn cursor-pointer">Import backup<input type="file" accept=".json" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              try { await importAll(await f.text(), 'merge'); clearSettingsCache(); setMsg('Backup imported (merged with existing data).'); } catch (err) { setMsg((err as Error).message); }
            }} /></label>
            <a className="btn btn-primary" href="#/transfer">Move data between devices</a>
            <button className="btn" disabled={!data.games.length} onClick={() => download('chessmind-games.pgn', exportPgn(data.games))}>Export games (PGN)</button>
            <button className="btn" onClick={() => setWipe(true)}>Erase all data</button>
          </div>
          {msg && <p className="mt-2 text-sm text-ink-200">{msg}</p>}
          <p className="mt-3 text-xs text-ink-300">{data.games.length} games, {data.attempts.length} exercise attempts, {data.ownExercises.length} positions from your games, {data.repertoire.length} repertoire lines.</p>
        </Card>}
        {tab === 'data' && <Card title="About">
          <p className="text-xs text-ink-300">Engine: Stockfish 19 (lite, WebAssembly) by the Stockfish developers, GPLv3, via stockfish.js by Nathan Rugg. Board: chessground (GPLv3) by Lichess. Rules: chess.js. Opening names: Lichess chess-openings (CC0). Puzzles: Lichess puzzle database (CC0). Videos are by the YouTube channels named under each one and play from YouTube. Pieces: Colin M.L. Burnett (cburnett, GPLv2+). ChessMind is therefore distributed under GPLv3.</p>
        </Card>}
      </div>
      <Modal open={wipe} onClose={() => setWipe(false)} title="Erase everything?">
        <p className="text-sm text-ink-300">All games, analysis, training history, repertoire and settings are deleted from this browser. This cannot be undone. Export a backup first if you might want it back.</p>
        <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={() => setWipe(false)}>Cancel</button><button className="btn btn-primary" onClick={async () => { await wipeAll(); clearSettingsCache(); setWipe(false); location.reload(); }}>Erase</button></div>
      </Modal>
    </Page>
  );
}
