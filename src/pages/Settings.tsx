import { useEffect, useState } from 'react';
import { Page, Card, Segmented, Modal, Spinner } from '../ui/common';
import { useAppData } from '../services/data';
import { saveSettings, apiKey, clearSettingsCache, type Settings } from '../store/settings';
import { exportAll, importAll, wipeAll, kv } from '../store/db';
import { reanalyzeAll } from '../services/analysisQueue';
import { download, exportPgn } from '../services/importer';
import { setSound } from '../services/sound';
import { Board } from '../ui/Board';
import { syncChessCom, subscribeSync, type SyncStatus } from '../sync/session';
import { setAnalysisFlavor, fullEngineAvailable } from '../engine/browser';

export function SettingsPage() {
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
  const [store, setStore] = useState<{ used: number; persisted: boolean } | null>(null);
  useEffect(() => { (async () => { try { const e = await navigator.storage?.estimate?.(); const p = await navigator.storage?.persisted?.(); if (e) setStore({ used: e.usage ?? 0, persisted: !!p }); } catch { /* unsupported */ } })(); }, []);
  const [sync, setSyncSt] = useState<SyncStatus | null>(null);
  if (!s || !data) return <Page title="Settings"><Spinner /></Page>;
  const upd = async (p: Partial<Settings>) => { const n = await saveSettings(p); setS({ ...n }); if ('sound' in p) setSound(!!p.sound); };
  return (
    <Page title="Settings">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Chess.com" className="lg:col-span-2 card-hi">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_auto] items-end">
            <label className="block"><span className="label">Chess.com username</span>
              <input className="input mt-1" defaultValue={s.chesscomUser} placeholder="your username" autoCapitalize="none" autoCorrect="off" onBlur={(e) => { if (e.target.value.trim() !== s.chesscomUser) void upd({ chesscomUser: e.target.value.trim() }); }} />
              <span className="text-xs text-ink-400">Public data only, no password. Every time you open ChessMind, games you played since your last visit are imported and analysed.</span></label>
            <button className="btn btn-primary" disabled={!s.chesscomUser || sync?.running} onClick={() => syncChessCom()}>{sync?.running ? <><Spinner /> Syncing</> : 'Sync now'}</button>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brass-400" checked={s.autoSync} onChange={(e) => upd({ autoSync: e.target.checked })} />Sync automatically when the app opens</label>
          {sync?.message && <p className={`mt-2 text-sm ${sync.error ? 'text-mistake' : 'text-ink-300'}`}>{sync.message}</p>}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block"><span className="label">Target rating</span><input className="input mt-1 !w-32" inputMode="numeric" value={s.targetRating} onChange={(e) => upd({ targetRating: Number(e.target.value.replace(/\D/g, '')) || 2500 })} />
              <span className="text-xs text-ink-400 block">Milestones on the way (1800, 2000, 2200) are shown on Today.</span></label>
            <div><span className="label">Rate my skills against</span><div className="mt-1"><Segmented value={s.ratingPool} onChange={(v) => upd({ ratingPool: v })} options={[{ value: 'auto', label: 'Most played' }, { value: 'rapid', label: 'Rapid' }, { value: 'blitz', label: 'Blitz' }, { value: 'bullet', label: 'Bullet' }]} /></div>
              <span className="text-xs text-ink-400">Your skill ratings are anchored to this Chess.com rating.</span></div>
          </div>
        </Card>
        <Card title="You">
          <div className="space-y-3">
            <label className="block"><span className="label">Display name</span><input className="input mt-1" value={s.playerName} onChange={(e) => upd({ playerName: e.target.value })} /></label>
            <label className="block"><span className="label">Usernames on other sites (comma separated)</span><input className="input mt-1" defaultValue={s.aliases.join(', ')} onBlur={(e) => upd({ aliases: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="e.g. mylichessname, mychesscomname" />
              <span className="text-xs text-ink-400">Used to tell which colour you played in imported games.</span></label>
            <label className="block"><span className="label">Starting rating for the estimate</span><input className="input mt-1 !w-32" inputMode="numeric" value={s.startingElo} onChange={(e) => upd({ startingElo: Number(e.target.value.replace(/\D/g, '')) || 1250 })} />
              <span className="text-xs text-ink-400 block">Your estimate starts here and moves with results against ChessMind opponents.</span></label>
            <div><span className="label">Coach explanations</span><div className="mt-1"><Segmented value={s.coachLevel} onChange={(v) => upd({ coachLevel: v })} options={[{ value: 'auto', label: 'Auto' }, { value: 'beginner', label: 'Simple' }, { value: 'intermediate', label: 'Club' }, { value: 'advanced', label: 'Advanced' }]} /></div>
              <span className="text-xs text-ink-400">Auto: simple below ~1450, more detail as your estimate rises.</span></div>
          </div>
        </Card>
        <Card title="Board">
          <div className="grid grid-cols-[1fr_140px] gap-4 items-start">
            <div className="space-y-3">
              <div><span className="label">Theme</span><div className="mt-1"><Segmented value={s.boardTheme} onChange={(v) => upd({ boardTheme: v })} options={[{ value: 'walnut', label: 'Walnut' }, { value: 'slate', label: 'Slate' }, { value: 'green', label: 'Green' }, { value: 'marble', label: 'Marble' }]} /></div></div>
              {([['showCoords', 'Show coordinates'], ['animation', 'Animate moves'], ['sound', 'Move sounds']] as const).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brass-400" checked={s[k]} onChange={(e) => upd({ [k]: e.target.checked })} />{l}</label>
              ))}
            </div>
            <Board fen="r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3" movable="none" theme={s.boardTheme} coords={s.showCoords} />
          </div>
        </Card>
        <Card title="Analysis">
          <div className="space-y-3">
            <div><span className="label">Review depth</span><div className="mt-1"><Segmented value={String(s.analysisDepth)} onChange={(v) => upd({ analysisDepth: Number(v) })} options={[{ value: '10', label: 'Fast (10)' }, { value: '12', label: 'Standard (12)' }, { value: '14', label: 'Deep (14)' }, { value: '16', label: 'Deepest (16)' }]} /></div>
              <span className="text-xs text-ink-400">Higher depth is more reliable but slower, especially on Chromebooks. Changing it does not re-analyse old games.</span></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brass-400" checked={s.autoAnalyze} onChange={(e) => upd({ autoAnalyze: e.target.checked })} />Analyse games automatically when they finish</label>
            <div><span className="label">Engine for game reviews</span><div className="mt-1"><Segmented value={s.engine} onChange={(v) => { if (v === 'full' && !full) return; void upd({ engine: v }); setAnalysisFlavor(v); }} options={[{ value: 'lite', label: 'Stockfish 19 lite' }, { value: 'full', label: full ? 'Stockfish 19 full' : 'Full (not installed)' }]} /></div>
              <span className="text-xs text-ink-400">Chess.com's Game Review also runs on Stockfish. Lite (2 MB, smaller network) is right for phones; the full build (99 MB, full NNUE network) is stronger and suits laptops. {full ? 'Installed on this site.' : 'To add it, build with FULL_ENGINE=1 (see README).'}</span></div>
            <button className="btn btn-sm" onClick={async () => { await reanalyzeAll(); setMsg('Re-analysis started: every game is reviewed again with the current engine and depth. Old reviews stay visible until each is replaced.'); }}>Re-analyse all games with these settings</button>
            {msg && <p className="text-xs text-ink-300">{msg}</p>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brass-400" checked={s.voice} onChange={(e) => upd({ voice: e.target.checked })} />Voice coach: read review comments aloud</label>
          </div>
        </Card>
        <Card title="Opening database (optional)">
          <p className="text-sm text-ink-300">Master games and "what players at your level play" come from the free Lichess opening explorer. If Lichess asks for it, paste a free personal token here (lichess.org → Preferences → API access tokens; no permissions needed). You don't need to play on Lichess.</p>
          <div className="mt-3 flex gap-2"><input type="password" className="input" placeholder={hasToken ? '•••••••• (saved)' : 'lip_…'} value={tok} onChange={(e) => setTok(e.target.value)} />
            <button className="btn" disabled={!tok} onClick={async () => { await kv.set('lichessToken', tok.trim()); setTok(''); setHasToken(true); }}>Save</button>
            {hasToken && <button className="btn" onClick={async () => { await kv.set('lichessToken', ''); setHasToken(false); }}>Remove</button>}</div>
          <p className="mt-2 text-xs text-ink-500">Stored only on this device, never in backups, sent only to the Lichess explorer.</p>
        </Card>
        <Card title="Claude coach (optional)">
          <p className="text-sm text-ink-300">Everything in ChessMind works without this. With an Anthropic API key, the AI Coach can hold a free conversation about positions; it must base every evaluation on the Stockfish engine running in your browser.</p>
          <p className="mt-2 text-xs text-ink-400">The key is stored only in this browser (IndexedDB), is never included in exports, and is sent only to api.anthropic.com. Usage is billed to your Anthropic account. Anyone with access to this browser profile could read it.</p>
          <div className="mt-3 flex gap-2"><input type="password" className="input" placeholder={hasKey ? '•••••••• (saved)' : 'sk-ant-…'} value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn" disabled={!key} onClick={async () => { await apiKey.set(key.trim()); setKey(''); setHasKey(true); await upd({ aiEnabled: true }); }}>Save</button>
            {hasKey && <button className="btn" onClick={async () => { await apiKey.set(''); setHasKey(false); await upd({ aiEnabled: false }); }}>Remove</button>}</div>
          <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brass-400" disabled={!hasKey} checked={s.aiEnabled && hasKey} onChange={(e) => upd({ aiEnabled: e.target.checked })} />Use Claude in the AI Coach</label>
          <label className="mt-2 block"><span className="label">Model</span><input className="input mt-1" value={s.aiModel} onChange={(e) => upd({ aiModel: e.target.value })} /></label>
        </Card>
        <Card title="Your data" className="lg:col-span-2">
          <p className="text-sm text-ink-300">Everything is stored in this browser (IndexedDB) and survives restarts. Export a backup regularly, especially before clearing browser data or switching devices.</p>
          {store && <p className="mt-1 text-xs text-ink-400">Using {(store.used / 1048576).toFixed(1)} MB on this device · {store.persisted ? 'protected from automatic clean-up ✓' : 'the browser may clear it if space runs low (add ChessMind to your Home Screen on iPhone)'}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn" onClick={async () => { download(`chessmind-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportAll(), 'application/json'); await kv.set('lastBackup', Date.now()); setMsg('Backup saved. Keep it somewhere safe (Files, iCloud, Drive).'); }}>Export full backup (JSON)</button>
            <label className="btn cursor-pointer">Import backup…<input type="file" accept=".json" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              try { await importAll(await f.text(), 'merge'); clearSettingsCache(); setMsg('Backup imported (merged with existing data).'); } catch (err) { setMsg((err as Error).message); }
            }} /></label>
            <a className="btn btn-primary" href="#/transfer">Move data between devices</a>
            <button className="btn" disabled={!data.games.length} onClick={() => download('chessmind-games.pgn', exportPgn(data.games))}>Export games (PGN)</button>
            <button className="btn" onClick={() => setWipe(true)}>Erase all data…</button>
          </div>
          {msg && <p className="mt-2 text-sm text-ink-200">{msg}</p>}
          <p className="mt-3 text-xs text-ink-500">{data.games.length} games · {data.attempts.length} exercise attempts · {data.ownExercises.length} positions from your games · {data.repertoire.length} repertoire lines.</p>
        </Card>
        <Card title="About" className="lg:col-span-2">
          <p className="text-xs text-ink-400">Engine: Stockfish 19 (lite, WebAssembly) by the Stockfish developers, GPLv3, via stockfish.js by Nathan Rugg. Board: chessground (GPLv3) by Lichess. Rules: chess.js. Opening names: Lichess chess-openings (CC0). Pieces: Colin M.L. Burnett (cburnett, GPLv2+). ChessMind is therefore distributed under GPLv3.</p>
        </Card>
      </div>
      <Modal open={wipe} onClose={() => setWipe(false)} title="Erase everything?">
        <p className="text-sm text-ink-300">All games, analysis, training history, repertoire and settings are deleted from this browser. This cannot be undone. Export a backup first if you might want it back.</p>
        <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={() => setWipe(false)}>Cancel</button><button className="btn btn-primary" onClick={async () => { await wipeAll(); clearSettingsCache(); setWipe(false); location.reload(); }}>Erase</button></div>
      </Modal>
    </Page>
  );
}
