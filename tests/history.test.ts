import { describe, expect, it } from 'vitest';
import { sameMistakeBefore } from '../src/analysis/history';
import type { GameRecord, MoveAnalysis } from '../src/analysis/types';
const mv = (ply: number, key: string, cls = 'blunder', confidence = 0.9, color = 'w') => ({ ply, color, cls, san: 'Nf3', tags: [{ key, confidence, why: '' }] }) as unknown as MoveAnalysis;
const game = (id: string, date: number, moves: MoveAnalysis[]) => ({ id, date, userColor: 'w', opponent: { kind: 'human', name: `opp-${id}` }, analysis: { moves } }) as unknown as GameRecord;
const now = game('now', 100, [mv(20, 'back_rank')]);
const games = [
  game('a', 10, [mv(8, 'back_rank'), mv(12, 'missed_fork')]),
  game('b', 20, [mv(9, 'back_rank', 'blunder', 0.9, 'b'), mv(10, 'back_rank', 'inaccuracy')]),
  game('c', 30, [mv(14, 'back_rank', 'mistake'), mv(30, 'back_rank', 'miss')]),
  game('d', 40, [mv(6, 'back_rank', 'blunder', 0.2)]),
  now, game('later', 200, [mv(4, 'back_rank')]),
];
describe('the same mistake in earlier games', () => {
  it('counts only your own serious mistakes with the same clear cause, before this game', () => {
    const r = sameMistakeBefore(games, now, now.analysis!.moves[0])!;
    expect(r).toMatchObject({ count: 3, games: 2, key: 'back_rank' });
    expect(r.recent.map((x) => [x.gameId, x.ply])).toEqual([['c', 30], ['c', 14], ['a', 8]]);
    expect(r.recent[0].opponent).toBe('opp-c');
  });
  it('says nothing when it is new, unclear, minor or not yours', () => {
    const t = (m: MoveAnalysis) => sameMistakeBefore(games, now, m);
    expect(t(mv(1, 'opposition'))).toBeNull();
    expect(t(mv(1, 'back_rank', 'blunder', 0.2))).toBeNull();
    expect(t(mv(1, 'back_rank', 'inaccuracy'))).toBeNull();
    expect(t(mv(1, 'back_rank', 'blunder', 0.9, 'b'))).toBeNull();
    expect(t({ ...mv(1, 'x'), tags: [] })).toBeNull();
  });
});
