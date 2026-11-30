// Chess.com sync: only new games are fetched and imported, colours and
// ratings come from the API, and a second sync adds nothing.
import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { fetchNewGames, toRecord, archiveMonth, type ChessComGame } from '../src/sync/chesscom';
import { saveImported, touchVisit } from '../src/sync/session';
import { games, wipeAll, resetDbHandle, ratings, kv } from '../src/store/db';
import { clockTimes, clockLeft, timeClassOf } from '../src/services/importer';

const pgn = (white: string, black: string, moves: string, result: string) => `[Event "Live Chess"]
[Site "Chess.com"]
[White "${white}"]
[Black "${black}"]
[Result "${result}"]
[WhiteElo "1500"]
[BlackElo "1480"]
[TimeControl "600"]
[Termination "${white} won by resignation"]

${moves} ${result}`;
const MOVES = '1. e4 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:57]} 2. Nf3 {[%clk 0:09:50]} 2... Nc6 {[%clk 0:09:41]} 3. Bb5 {[%clk 0:09:30]} 3... a6 {[%clk 0:09:20]}';

let t = 0;
const game = (end: number, white: string, black: string, extra: Partial<ChessComGame> = {}): ChessComGame => ({
  url: `https://www.chess.com/game/live/${++t}`, uuid: `u${t}`, pgn: pgn(white, black, MOVES, '1-0'), end_time: end, time_class: 'rapid', time_control: '600',
  rated: true, rules: 'chess', white: { username: white, rating: 1500 }, black: { username: black, rating: 1480 }, ...extra,
});
const OCT = Date.UTC(2026, 9, 15) / 1000, NOV = Date.UTC(2026, 10, 20) / 1000;
const ARCH = {
  'https://api.chess.com/pub/player/me/games/archives': { archives: ['https://api.chess.com/pub/player/me/games/2026/10', 'https://api.chess.com/pub/player/me/games/2026/11'] },
  'https://api.chess.com/pub/player/me/games/2026/10': { games: [game(OCT, 'Me', 'opp1'), game(OCT + 100, 'opp2', 'me', { accuracies: { white: 81.2, black: 74.5 } }), game(OCT + 200, 'me', 'x', { rules: 'chess960' })] },
  'https://api.chess.com/pub/player/me/games/2026/11': { games: [game(NOV, 'me', 'opp3')] },
  'https://api.chess.com/pub/player/me/stats': { chess_rapid: { last: { rating: 1512 } }, tactics: { highest: { rating: 1900 } } },
} as Record<string, unknown>;
const requested: string[] = [];
const fakeFetch = async (url: string) => { requested.push(url); const body = ARCH[url]; return { ok: !!body, status: body ? 200 : 404, json: async () => body }; };

describe('chess.com sync', () => {
  it('parses archive months and time classes', () => {
    expect(archiveMonth('https://api.chess.com/pub/player/me/games/2026/03')).toBe(202603);
    expect(timeClassOf('600')).toBe('rapid');
    expect(timeClassOf('180+2')).toBe('blitz');
    expect(timeClassOf('60')).toBe('bullet');
    expect(timeClassOf('1/259200')).toBe('daily');
  });
  it('reads clocks from time controls without an increment', () => {
    const p = pgn('a', 'b', MOVES, '1-0');
    expect(clockLeft(p)?.[0]).toBe(598100);
    const spent = clockTimes(p, '600')!;
    expect(spent).toHaveLength(6);
    expect(spent[2]).toBe(8100); // 9:58.1 -> 9:50
  });
  it('maps a game: colour, ratings, site accuracy', () => {
    const r = toRecord(game(OCT, 'Opp', 'ME', { accuracies: { white: 70, black: 88 } }), 'me')!;
    expect(r.userColor).toBe('b');
    expect(r.opponent.name).toBe('Opp');
    expect(r.userElo).toBe(1480);
    expect(r.siteAccuracy?.b).toBe(88);
    expect(r.timeClass).toBe('rapid');
    expect(r.clocks).toHaveLength(6);
    expect(toRecord(game(OCT, 'a', 'b'), 'me')).toBeNull();
  });
  it('first sync imports standard games; the next sync reads only newer months', async () => {
    resetDbHandle(); await wipeAll();
    const first = await fetchNewGames('me', 0, fakeFetch);
    expect(first.games).toHaveLength(3); // the chess960 game is skipped
    expect(first.newestEnd).toBe(NOV);
    expect(first.ratings?.rapid).toBe(1512);
    const added = await saveImported(first.games, 'Chess.com');
    expect(added).toHaveLength(3);
    expect((await ratings.all()).length).toBe(3);
    // Same games again: nothing new is stored.
    expect(await saveImported(first.games, 'Chess.com')).toHaveLength(0);
    requested.length = 0;
    const next = await fetchNewGames('me', first.newestEnd, fakeFetch);
    expect(next.games).toHaveLength(0);
    expect(requested.some((u) => u.endsWith('2026/10'))).toBe(false);
    expect((await games.all()).length).toBe(3);
  });
  it('unknown user gives a clear error', async () => {
    await expect(fetchNewGames('nobody', 0, fakeFetch)).rejects.toThrow(/not found/);
  });
  it('tracks visits: a long gap starts a new visit and remembers the previous one', async () => {
    await kv.set('visit', undefined);
    const v1 = await touchVisit(1_000_000);
    expect(v1.previousSeen).toBe(0);
    const v2 = await touchVisit(1_000_000 + 60_000);
    expect(v2.sessionStart).toBe(1_000_000);
    const v3 = await touchVisit(1_000_000 + 5 * 3600_000);
    expect(v3.previousSeen).toBe(1_060_000);
    expect(v3.sessionStart).toBe(1_000_000 + 5 * 3600_000);
  });
});
