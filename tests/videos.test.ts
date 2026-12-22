import { describe, expect, it } from 'vitest';
import { VIDEOS, videosFor, videosForAny } from '../src/data/videos';
import { PRINCIPLES } from '../src/data/principles';
import { COURSES } from '../src/data/repertoire';
import { THEORY_ENDGAMES } from '../src/data/endgames';
import { THEME_LABEL } from '../src/training/themes';
import { TRAIN_TOPICS } from '../src/ui/Video';
describe('explainer videos', () => {
  it('have valid, unique ids and say who made them', () => {
    expect(new Set(VIDEOS.map((v) => v.id)).size).toBe(VIDEOS.length);
    for (const v of VIDEOS) { expect(v.id).toMatch(/^[\w-]{11}$/); expect(v.title && v.channel && v.minutes > 0 && v.topics.length > 0, v.id).toBeTruthy(); }
  });
  it('cover every lesson, every opening course and every kind of endgame', () => {
    for (const p of PRINCIPLES) expect(videosFor(`lesson:${p.id}`).length, p.id).toBeGreaterThan(0);
    for (const c of COURSES) expect(videosFor(`opening:${c.id}`).length, c.id).toBeGreaterThan(0);
    for (const e of THEORY_ENDGAMES) expect(videosFor(`endgame:${e.theme}`).length, e.theme).toBeGreaterThan(0);
  });
  it('point only at things that exist', () => {
    const L = new Set(PRINCIPLES.map((p) => p.id)), O = new Set(COURSES.map((c) => c.id));
    for (const v of VIDEOS) for (const t of v.topics) {
      const [k, id] = t.split(':');
      expect(k === 'lesson' ? L.has(id) : k === 'opening' ? O.has(id) : k === 'train' ? id in TRAIN_TOPICS : !!THEME_LABEL[id], t).toBe(true);
    }
  });
  it('are not repeated when topics overlap', () => {
    const l = videosForAny(['tactic:mate_in_2', 'tactic:mate_in_3']);
    expect(new Set(l).size).toBe(l.length);
  });
});
describe('merging a backup', () => {
  it('keeps videos watched and daily puzzles from both devices', async () => {
    const { mergeKv } = await import('../src/store/db');
    expect(mergeKv('watched', ['a'], ['a', 'b'])).toEqual(['a', 'b']);
    expect(mergeKv('dailyPuzzles', { d1: 1 }, { d1: 2, d2: 3 })).toEqual({ d1: 1, d2: 3 });
  });
});
