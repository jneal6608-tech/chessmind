// Opening statistics from the free Lichess opening explorer
// (https://explorer.lichess.ovh): master games (2200+ over-the-board) and
// Lichess games filtered by rating and time control, so you see what players
// AT YOUR LEVEL actually play. Results are cached on the device so lines you
// have looked at still work offline. If Lichess requires it, a free personal
// API token (Settings) is sent with the request; it never leaves this device
// otherwise and is not included in backups.
import { kv } from '../store/db';

const BASE = 'https://explorer.lichess.ovh';
export interface ExplorerMove { uci: string; san: string; white: number; draws: number; black: number; total: number; averageRating?: number }
export interface ExplorerGame { id: string; winner: 'white' | 'black' | null; white: { name: string; rating: number }; black: { name: string; rating: number }; year?: number; month?: string; uci?: string }
export interface Explorer { white: number; draws: number; black: number; total: number; moves: ExplorerMove[]; topGames: ExplorerGame[]; opening?: { eco: string; name: string } | null }
export class ExplorerError extends Error { constructor(msg: string, public kind: 'token' | 'offline' | 'other') { super(msg); } }

type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown>; text: () => Promise<string> }>;
let fetchImpl: Fetch = (u, i) => fetch(u, i) as never;
/** Tests swap the network. */
export function setExplorerFetch(f: Fetch) { fetchImpl = f; mem.clear(); }

const mem = new Map<string, Explorer>();
const CACHE_KEY = 'explorerCache';
const CACHE_MAX = 400;

/** Lichess rating buckets around a rating: the one you are in and the next one up. */
export function ratingBuckets(r: number): number[] {
  const B = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
  const i = Math.max(0, B.findIndex((b, k) => r >= b && (k === B.length - 1 || r < B[k + 1])));
  return [B[i], B[Math.min(B.length - 1, i + 1)]].filter((x, k, a) => a.indexOf(x) === k);
}
export const speedsFor = (pool?: string) => (pool === 'rapid' ? ['rapid'] : pool === 'blitz' ? ['blitz'] : pool === 'bullet' ? ['bullet'] : pool === 'classical' || pool === 'daily' ? ['rapid', 'classical'] : ['blitz', 'rapid']);

function parse(j: Record<string, unknown>): Explorer {
  const moves = ((j.moves as Record<string, unknown>[]) ?? []).map((m) => {
    const w = Number(m.white) || 0, d = Number(m.draws) || 0, b = Number(m.black) || 0;
    return { uci: String(m.uci), san: String(m.san), white: w, draws: d, black: b, total: w + d + b, averageRating: m.averageRating as number | undefined };
  });
  const w = Number(j.white) || 0, d = Number(j.draws) || 0, b = Number(j.black) || 0;
  const games = [...((j.topGames as ExplorerGame[]) ?? []), ...((j.recentGames as ExplorerGame[]) ?? [])];
  return { white: w, draws: d, black: b, total: w + d + b, moves, topGames: games, opening: (j.opening as Explorer['opening']) ?? null };
}

async function get(url: string): Promise<Explorer> {
  const hit = mem.get(url);
  if (hit) return hit;
  const token = await kv.get<string>('lichessToken');
  let r;
  try {
    r = await fetchImpl(url, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
    if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 1500)); r = await fetchImpl(url, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined); }
  } catch {
    const cached = (await kv.get<Record<string, Explorer>>(CACHE_KEY))?.[url];
    if (cached) { mem.set(url, cached); return cached; }
    throw new ExplorerError('Offline: opening statistics need an internet connection (lines you opened before still work).', 'offline');
  }
  if (r.status === 401 || r.status === 403) throw new ExplorerError('Lichess asks for a free personal token for its opening database. Add one in Settings, under Coach and engine (lichess.org/account/oauth/token, no permissions needed).', 'token');
  if (!r.ok) throw new ExplorerError(`The opening database returned ${r.status}. Try again in a minute.`, 'other');
  const e = parse((await r.json()) as Record<string, unknown>);
  mem.set(url, e);
  // Keep a bounded copy on the device for offline use.
  const cache = (await kv.get<Record<string, Explorer>>(CACHE_KEY)) ?? {};
  cache[url] = e;
  const keys = Object.keys(cache);
  if (keys.length > CACHE_MAX) for (const k of keys.slice(0, keys.length - CACHE_MAX)) delete cache[k];
  await kv.set(CACHE_KEY, cache);
  return e;
}

/** Master games (over-the-board, 2200+) from a position. */
export const fetchMasters = (fen: string) => get(`${BASE}/masters?fen=${encodeURIComponent(fen)}&moves=12&topGames=8`);
/** Lichess games at your rating and time control from a position. */
export const fetchAtLevel = (fen: string, rating: number, pool?: string) =>
  get(`${BASE}/lichess?variant=standard&fen=${encodeURIComponent(fen)}&speeds=${speedsFor(pool).join(',')}&ratings=${ratingBuckets(rating).join(',')}&moves=12&topGames=0&recentGames=0`);
/** PGN of one master game. */
export async function fetchMasterPgn(id: string): Promise<string> {
  const key = 'masterPgn:' + id;
  const cached = await kv.get<string>(key);
  if (cached) return cached;
  const token = await kv.get<string>('lichessToken');
  let r;
  try { r = await fetchImpl(`${BASE}/master/pgn/${encodeURIComponent(id)}`, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined); }
  catch { throw new ExplorerError('Offline: master games need an internet connection.', 'offline'); }
  if (r.status === 401 || r.status === 403) throw new ExplorerError('Lichess asks for a free personal token: add one in Settings, under Coach and engine: Opening database.', 'token');
  if (!r.ok) throw new ExplorerError(`Could not load the game (${r.status}).`, 'other');
  const pgn = await r.text();
  await kv.set(key, pgn);
  return pgn;
}
/** Score for the side to move, 0..1 (draws count half). */
export const scoreFor = (m: { white: number; draws: number; black: number; total: number }, side: 'w' | 'b') => (m.total ? ((side === 'w' ? m.white : m.black) + m.draws / 2) / m.total : 0.5);
