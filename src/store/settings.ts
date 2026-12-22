import { kv } from './db';

export interface Settings {
  playerName: string;
  /** Usernames on other sites: used to find your colour in imported PGNs. */
  aliases: string[];
  startingElo: number;
  boardTheme: 'walnut' | 'slate' | 'green' | 'marble';
  showCoords: boolean;
  animation: boolean;
  sound: boolean;
  analysisDepth: number;
  autoAnalyze: boolean;
  coachLevel: 'auto' | 'beginner' | 'intermediate' | 'advanced';
  aiModel: string;
  aiEnabled: boolean;
  confirmMoves: boolean;
  /** Chess.com username: games are synced every time the app opens. */
  chesscomUser: string;
  autoSync: boolean;
  /** The rating you are working toward. */
  targetRating: number;
  /** Time class your coach anchors ratings to ('auto' = the one you play most). */
  ratingPool: 'auto' | 'rapid' | 'blitz' | 'bullet' | 'daily';
  /** Stockfish build for game reviews: lite (phones) or the full NNUE net (when deployed). */
  engine: 'lite' | 'full';
  /** Read coach comments aloud (browser speech, free). */
  voice: boolean;
  /** Minutes for today's plan. */
  planMinutes: number;
  /** Board letters and numbers inside the squares, or larger ones around the board. */
  coordsPlace: 'inside' | 'outside';
  /** Which version of the app last wrote these settings (see migrateSettings). */
  uiVersion?: number;
}
export const DEFAULT_SETTINGS: Settings = {
  playerName: 'You', aliases: [], startingElo: 1250, boardTheme: 'green', showCoords: true, animation: true,
  sound: true, analysisDepth: 14, autoAnalyze: true, coachLevel: 'auto', aiModel: 'claude-opus-5-5', aiEnabled: false,
  confirmMoves: false, chesscomUser: '', autoSync: true, targetRating: 2500, ratingPool: 'auto', engine: 'lite', voice: false, planMinutes: 20, coordsPlace: 'inside', uiVersion: 2,
};
/** Settings saved by an older version: the green board is the new default, once; a later choice sticks. */
export function migrateSettings(s: Partial<Settings>): Partial<Settings> {
  if ((s.uiVersion ?? 1) >= 2) return s;
  return { ...s, boardTheme: 'green', uiVersion: 2 };
}
let cache: Settings | null = null;
export async function getSettings(): Promise<Settings> {
  if (cache) return cache;
  cache = { ...DEFAULT_SETTINGS, ...migrateSettings((await kv.get<Partial<Settings>>('settings')) ?? {}) };
  return cache;
}
export async function saveSettings(p: Partial<Settings>) {
  cache = { ...(await getSettings()), ...p };
  await kv.set('settings', cache);
  return cache;
}
export function clearSettingsCache() { cache = null; }
/** The API key is kept apart from settings and is never included in exports. */
export const apiKey = {
  get: () => kv.get<string>('apiKey'),
  set: (k: string) => kv.set('apiKey', k),
};
