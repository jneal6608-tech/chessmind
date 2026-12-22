import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COURSES } from '../src/data/repertoire';
import { COURSE_MATCH } from '../src/analysis/openingRecs';
import { courseFen, courseMoves, coursesByUse, openingPerformance, resultsFor } from '../src/analysis/openingResults';
import { parseRows } from '../src/training/library';
import type { GameRecord } from '../src/analysis/types';
const g = (name: string, userColor: 'w' | 'b', result: string, date = 1) => ({ id: `${name}${userColor}${result}${date}`, date, userColor, result, opening: { eco: 'C50', name, ply: 6 } }) as unknown as GameRecord;
describe('results per opening', () => {
  const games = [g('Italian Game: Giuoco Piano', 'w', '1-0', 1), g('Italian Game', 'w', '0-1', 3), g('Italian Game', 'w', '1/2-1/2', 2), g('Italian Game', 'w', '*', 4), g('Italian Game', 'b', '0-1', 5), g('Caro-Kann Defense', 'b', '0-1', 6)];
  it('counts wins, draws and losses for your colour only, and skips unfinished games', () => {
    expect(resultsFor('italian', games)).toMatchObject({ games: 3, w: 1, d: 1, l: 1, score: 0.5 });
    expect(resultsFor('italian', games)!.list.map((x) => x.date)).toEqual([3, 2, 1]);
    expect(resultsFor('caro', games)).toMatchObject({ games: 1, w: 1, l: 0, score: 1 });
    expect(resultsFor('london', games)).toBeNull();
    expect(resultsFor('nope', games)).toBeNull();
  });
  it('lists what you play most first, and keeps every course', () => {
    const l = coursesByUse(games);
    expect(l[0].c.id).toBe('italian');
    expect(l).toHaveLength(COURSES.length);
  });
  it('sums up families per colour', () => {
    expect(openingPerformance({ games }).find((r) => r.family === 'Italian Game' && r.color === 'w')).toMatchObject({ games: 4, w: 1, d: 1, l: 1 });
  });
});
describe('courses', () => {
  it('are shown by a position of their own', () => {
    const fens = COURSES.map(courseFen);
    const same = COURSES.filter((_, i) => fens.indexOf(fens[i]) !== i).map((c) => c.id);
    expect(same).toEqual([]);
  });
  it('each have a way to match your games, a position of their own, and puzzles', () => {
    for (const c of COURSES) {
      expect(COURSE_MATCH[c.id], c.id).toBeTruthy();
      expect(courseMoves(c).length, c.id).toBeGreaterThanOrEqual(2);
      expect(courseFen(c)).toMatch(/ [wb] /);
      const f = `public/puzzles/opening-${c.id}.txt`;
      expect(existsSync(f), c.id).toBe(true);
      expect(parseRows(readFileSync(f, 'utf8')).length, c.id).toBeGreaterThan(20);
    }
  });
});
