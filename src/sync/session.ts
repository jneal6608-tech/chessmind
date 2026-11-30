// What happens every time ChessMind opens: remember when you were last here,
// pull the Chess.com games you played since then, and queue them for analysis.
import { games as G, kv, ratings as R } from '../store/db';
import { getSettings, saveSettings } from '../store/settings';
import { sameGame } from '../services/importer';
import { fetchNewGames, type SiteRatings, type SyncState } from './chesscom';
import type { GameRecord } from '../analysis/types';
import { analyzeSoon } from '../services/analysisQueue';

export interface Visit {
  /** Start of the current visit. */
  sessionStart: number;
  /** Last activity (updated while the app is open). */
  lastSeen: number;
  /** When the previous visit ended: "since you were last here" counts from this. */
  previousSeen: number;
}
export interface SyncStatus { running: boolean; message: string; added: number; error?: string; at?: number }

const GAP = 30 * 60 * 1000; // more than 30 minutes away = a new visit
let status: SyncStatus = { running: false, message: '', added: 0 };
const subs = new Set<(s: SyncStatus) => void>();
const set = (p: Partial<SyncStatus>) => { status = { ...status, ...p }; subs.forEach((f) => f(status)); };
export function subscribeSync(f: (s: SyncStatus) => void) { subs.add(f); f(status); return () => { subs.delete(f); }; }

export async function touchVisit(now = Date.now()): Promise<Visit> {
  const v = await kv.get<Visit>('visit');
  let next: Visit;
  if (!v) next = { sessionStart: now, lastSeen: now, previousSeen: 0 };
  else if (now - v.lastSeen > GAP) next = { sessionStart: now, lastSeen: now, previousSeen: v.lastSeen };
  else next = { ...v, lastSeen: now };
  await kv.set('visit', next);
  return next;
}
export const getVisit = () => kv.get<Visit>('visit');
export const getSyncState = () => kv.get<SyncState>('sync');
export const getSiteRatings = () => kv.get<SiteRatings>('siteRatings');

/** Store new games (skipping ones already there) and their ratings. Returns the games added. */
export async function saveImported(list: GameRecord[], platform: string): Promise<GameRecord[]> {
  const existing = await G.all();
  const ids = new Set(existing.map((g) => g.externalId).filter(Boolean));
  const added: GameRecord[] = [];
  for (const g of list) {
    if ((g.externalId && ids.has(g.externalId)) || existing.some((e) => e.id === g.id || sameGame(e, g))) continue;
    await G.put(g);
    added.push(g);
    if (g.userElo && g.timeClass) await R.put({ id: `${platform}-${g.timeClass}-${g.date}`, date: g.date, platform, timeControl: g.timeClass, rating: g.userElo });
  }
  return added;
}

let inflight: Promise<GameRecord[]> | null = null;
/** Pull new Chess.com games now. Safe to call repeatedly; one sync runs at a time. */
export function syncChessCom(usernameOverride?: string): Promise<GameRecord[]> {
  inflight ??= (async () => {
    const s = await getSettings();
    const username = (usernameOverride ?? s.chesscomUser).trim();
    if (!username) return [];
    let st = await getSyncState();
    if (!st || st.username.toLowerCase() !== username.toLowerCase()) st = { username, newestEnd: 0, lastSyncAt: 0, lastAdded: 0 };
    set({ running: true, message: st.newestEnd ? 'Checking Chess.com for new games…' : 'Importing your recent Chess.com games…', error: undefined });
    try {
      const res = await fetchNewGames(username, st.newestEnd, undefined, 60, (m) => set({ message: m }));
      const added = await saveImported(res.games, 'Chess.com');
      if (res.ratings) await kv.set('siteRatings', res.ratings);
      if (!s.aliases.map((a) => a.toLowerCase()).includes(username.toLowerCase())) await saveSettings({ aliases: [...s.aliases, username] });
      await kv.set('sync', { ...st, newestEnd: res.newestEnd, lastSyncAt: Date.now(), lastAdded: added.length, lastError: undefined } satisfies SyncState);
      set({ running: false, added: added.length, at: Date.now(), message: added.length ? `${added.length} new game${added.length === 1 ? '' : 's'} from Chess.com` : 'Up to date with Chess.com' });
      if (added.length) analyzeSoon();
      return added;
    } catch (e) {
      const msg = e instanceof TypeError || !navigator.onLine ? 'Offline or Chess.com unreachable: your games will sync next time.' : (e as Error).message || 'Could not reach Chess.com.';
      await kv.set('sync', { ...st, lastError: msg } satisfies SyncState);
      set({ running: false, error: msg, message: msg });
      return [];
    } finally { inflight = null; }
  })();
  return inflight;
}

/** Called once when the app starts. */
export async function startSession() {
  await touchVisit();
  const beat = setInterval(() => { void touchVisit(); }, 60000);
  addEventListener?.('pagehide', () => { clearInterval(beat); void touchVisit(); });
  const s = await getSettings();
  if (s.chesscomUser && s.autoSync) void syncChessCom();
  // An app left open (or parked on the iPhone home screen) syncs again when you come back to it.
  document.addEventListener?.('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    const st = await getSyncState();
    await touchVisit();
    const cur = await getSettings();
    if (cur.chesscomUser && cur.autoSync && (!st || Date.now() - st.lastSyncAt > 20 * 60000)) void syncChessCom();
  });
}
