// Chess.com sync. Uses the public, read-only Published-Data API
// (https://api.chess.com/pub/...), which needs no login and allows browser
// requests. Every time the app opens it fetches only the monthly archives that
// can contain games newer than the last one it saw, imports those games, and
// remembers where it stopped.
import type { GameRecord } from '../analysis/types';
import { parseGame } from '../services/importer';

export interface ChessComPlayer { username: string; rating?: number; result?: string }
export interface ChessComGame {
  url: string;
  uuid?: string;
  pgn?: string;
  end_time: number; // seconds
  time_class?: string;
  time_control?: string;
  rated?: boolean;
  rules: string;
  accuracies?: { white?: number; black?: number };
  white: ChessComPlayer;
  black: ChessComPlayer;
}
export interface SiteRatings { rapid?: number; blitz?: number; bullet?: number; daily?: number; puzzles?: number; puzzleRush?: number; fetchedAt: number }

export interface SyncState {
  username: string;
  /** end_time (seconds) of the newest game imported so far. */
  newestEnd: number;
  lastSyncAt: number;
  lastAdded: number;
  lastError?: string;
}
export interface SyncResult { games: GameRecord[]; newestEnd: number; ratings?: SiteRatings; scanned: number }

type Fetch = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
const API = 'https://api.chess.com/pub/player/';

/** "https://api.chess.com/pub/player/x/games/2026/11" -> 202611 */
export const archiveMonth = (url: string) => { const m = url.match(/(\d{4})\/(\d{2})\/?$/); return m ? Number(m[1]) * 100 + Number(m[2]) : 0; };
export const monthOfTime = (sec: number) => { const d = new Date(sec * 1000); return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1; };

/** One Chess.com game -> a ChessMind game record (colour from the username). */
export function toRecord(g: ChessComGame, username: string): GameRecord | null {
  if (!g.pgn || g.rules !== 'chess') return null;
  const me = username.toLowerCase();
  const color: 'w' | 'b' | null = g.white.username?.toLowerCase() === me ? 'w' : g.black.username?.toLowerCase() === me ? 'b' : null;
  if (!color) return null;
  let parsed;
  try { parsed = parseGame(g.pgn, [username], color); } catch { return null; }
  const rec = parsed.rec;
  if (!rec.moves.length) return null;
  const mine = color === 'w' ? g.white : g.black, theirs = color === 'w' ? g.black : g.white;
  return {
    ...rec,
    id: 'cc-' + (g.uuid ?? g.url.split('/').pop() ?? String(g.end_time)),
    userColor: color,
    date: g.end_time * 1000,
    site: 'chesscom', externalId: g.url, url: g.url,
    timeClass: g.time_class ?? rec.timeClass, rated: g.rated,
    timeControl: g.time_control ?? rec.timeControl,
    userElo: mine.rating ?? rec.userElo,
    opponent: { kind: 'human', name: theirs.username, elo: theirs.rating },
    siteAccuracy: g.accuracies ? { w: g.accuracies.white, b: g.accuracies.black } : undefined,
  };
}

/**
 * Fetch games that ended after `newestEnd` (seconds). On a first sync
 * (`newestEnd` = 0) it walks back from the newest month until `firstMax`
 * games are found.
 */
/** Chess.com asks clients to slow down with 429: wait and try again (up to 3 times). */
function politely(f: Fetch, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Fetch {
  return async (url) => {
    for (let i = 0; ; i++) {
      const r = await f(url);
      if (r.status !== 429 || i >= 3) return r;
      await wait(1500 * (i + 1));
    }
  };
}

export async function fetchNewGames(username: string, newestEnd: number, f0: Fetch = fetch as unknown as Fetch, firstMax = 60, onProgress?: (msg: string) => void): Promise<SyncResult> {
  const f = politely(f0);
  const u = encodeURIComponent(username.trim().toLowerCase());
  const a = await f(`${API}${u}/games/archives`);
  if (a.status === 404) throw new Error(`Chess.com user "${username}" was not found.`);
  if (!a.ok) throw new Error(`Chess.com returned ${a.status}. Try again in a minute.`);
  const { archives = [] } = (await a.json()) as { archives?: string[] };
  const fromMonth = newestEnd ? monthOfTime(newestEnd) : 0;
  const months = archives.filter((x) => archiveMonth(x) >= fromMonth).sort((x, y) => archiveMonth(y) - archiveMonth(x));
  const out: GameRecord[] = [];
  let scanned = 0, newest = newestEnd;
  for (const url of months) {
    onProgress?.(`Reading ${String(archiveMonth(url)).replace(/(\d{4})(\d{2})/, '$1-$2')}…`);
    const r = await f(url);
    if (!r.ok) { if (out.length) break; throw new Error(`Chess.com returned ${r.status} for an archive.`); }
    const { games = [] } = (await r.json()) as { games?: ChessComGame[] };
    for (const g of games.slice().sort((x, y) => y.end_time - x.end_time)) {
      scanned++;
      if (g.end_time <= newestEnd) continue;
      const rec = toRecord(g, username);
      if (!rec) continue;
      out.push(rec);
      newest = Math.max(newest, g.end_time);
    }
    if (!newestEnd && out.length >= firstMax) break;
  }
  const games = (!newestEnd ? out.slice(0, firstMax) : out).sort((x, y) => x.date - y.date);
  if (!newestEnd && games.length) newest = Math.max(...games.map((g) => g.date / 1000));
  let ratings: SiteRatings | undefined;
  try {
    const s = await f(`${API}${u}/stats`);
    if (s.ok) {
      const j = (await s.json()) as Record<string, { last?: { rating?: number }; highest?: { rating?: number }; best?: { score?: number } } | undefined>;
      ratings = { rapid: j.chess_rapid?.last?.rating, blitz: j.chess_blitz?.last?.rating, bullet: j.chess_bullet?.last?.rating, daily: j.chess_daily?.last?.rating,
        puzzles: j.tactics?.highest?.rating, puzzleRush: j.puzzle_rush?.best?.score, fetchedAt: Date.now() };
    }
  } catch { /* ratings are optional */ }
  return { games, newestEnd: newest, ratings, scanned };
}
