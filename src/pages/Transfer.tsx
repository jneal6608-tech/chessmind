// MOVE YOUR DATA: everything lives on the device (free, private), so moving
// between iPhone and laptop is a backup file. On iPhone the share sheet saves
// it to Files / iCloud Drive or AirDrops it; importing MERGES, so training on
// both devices is combined and nothing is lost.
import { useEffect, useState } from 'react';
import { Page, Card, Spinner } from '../ui/common';
import { useAppData } from '../services/data';
import { exportAll, importAll, kv } from '../store/db';
import { clearSettingsCache } from '../store/settings';
import { download } from '../services/importer';
import { CoachSays } from '../ui/Coach';

export function TransferPage() {
  const [data] = useAppData();
  const [last, setLast] = useState<{ exported?: number; imported?: number }>({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { Promise.all([kv.get<number>('lastBackup'), kv.get<number>('lastImport')]).then(([e, i]) => setLast({ exported: e, imported: i })); }, []);
  if (!data) return <Page title="Move your data" icon="devices"><Spinner /></Page>;
  const name = `chessmind-${new Date().toISOString().slice(0, 10)}.json`;
  async function share() {
    setBusy(true); setMsg('');
    try {
      const json = await exportAll();
      const file = new File([json], name, { type: 'application/json' });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'ChessMind backup' });
      else download(name, json, 'application/json');
      await kv.set('lastBackup', Date.now()); setLast((l) => ({ ...l, exported: Date.now() }));
      setMsg('Backup ready. Open it on your other device with "Import" below.');
    } catch (e) { if ((e as Error).name !== 'AbortError') setMsg((e as Error).message); }
    setBusy(false);
  }
  async function load(f: File) {
    setBusy(true); setMsg('');
    try {
      await importAll(await f.text(), 'merge');
      clearSettingsCache();
      await kv.set('lastImport', Date.now()); setLast((l) => ({ ...l, imported: Date.now() }));
      setMsg('Merged. Games, training, lessons, exams and Woodpecker progress from the other device are now here too; this device kept its own settings.');
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }
  const when = (t?: number) => (t ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'never');
  return (
    <Page title="Move your data" icon="devices" subtitle="ChessMind keeps everything on the device: free and private. To use it on your iPhone and your laptop, pass a backup file between them. Importing merges, so nothing is lost.">
      <CoachSays text="Tip: save the backup to iCloud Drive (or Google Drive). Then on the other device, open ChessMind, go to Move your data, tap Import and pick the file. Do it after a training session on one device, and before you start on the other." />
      <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
        <Card className="" title="1. Send from this device">
          <p className="text-sm text-ink-300">On iPhone this opens the share sheet: choose <b>Save to Files</b> (iCloud Drive) or <b>AirDrop</b> to your laptop. On a computer it downloads the file.</p>
          <button className="btn btn-primary mt-4 btn-lg w-full" disabled={busy} onClick={share}>{busy ? <Spinner /> : 'Share backup'}</button>
          <p className="mt-2 text-xs text-ink-300">Last sent: {when(last.exported)}. {data.games.length} games, {data.attempts.length} answers</p>
        </Card>
        <Card className="" title="2. Receive on the other device">
          <p className="text-sm text-ink-300">Pick the backup file. Games, puzzle and drill history, lessons, exams, Woodpecker cycles and repertoire are combined; settings on this device stay as they are.</p>
          <label className="btn mt-4 btn-lg w-full cursor-pointer">{busy ? <Spinner /> : 'Import backup'}<input type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} /></label>
          <p className="mt-2 text-xs text-ink-300">Last received: {when(last.imported)}</p>
        </Card>
      </div>
      {msg && <p className="mt-4 text-sm text-ink-200">{msg}</p>}
      <p className="mt-6 text-xs text-ink-300">Your Chess.com games also sync on each device by themselves; the backup carries everything else (training, ratings, progress). API keys and tokens are never included.</p>
    </Page>
  );
}
