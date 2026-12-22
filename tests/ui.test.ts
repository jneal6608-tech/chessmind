import { describe, expect, it } from 'vitest';
import { NAV } from '../src/ui/nav';
import { migrateSettings } from '../src/store/settings';

describe('menu', () => {
  const paths = NAV.flatMap((n) => [n.path, ...(n.children ?? []).map((c) => c.path)]);
  it('reaches every original feature', () => {
    for (const p of ['today', 'play', 'play/nemesis', 'puzzles/rated', 'puzzles/rush', 'puzzles/pressure', 'puzzles/daily', 'puzzles/custom', 'train/woodpecker', 'training/session/mistakes', 'training/session/review',
      'learn', 'openings', 'openings/mine', 'openings/repertoire', 'train/endgames', 'watch', 'train', 'training/session/daily', 'train/finish', 'train/hold', 'train/visualize', 'train/imagination', 'train/vision',
      'train/language', 'train/think', 'train/blind', 'exam', 'games', 'film', 'progress', 'progress/map', 'progress/dna', 'progress/style', 'analysis', 'coach', 'settings', 'transfer'])
      expect(paths, p).toContain(p);
  });
  it('has no duplicate entries inside one menu', () => {
    for (const n of NAV) { const c = (n.children ?? []).map((x) => x.path); expect(new Set(c).size).toBe(c.length); }
  });
});

describe('settings from the old version', () => {
  it('moves to the green board once', () => {
    expect(migrateSettings({ boardTheme: 'walnut' })).toMatchObject({ boardTheme: 'green', uiVersion: 2 });
  });
  it('keeps a theme chosen afterwards', () => {
    expect(migrateSettings({ boardTheme: 'walnut', uiVersion: 2 }).boardTheme).toBe('walnut');
  });
  it('keeps everything else', () => {
    expect(migrateSettings({ boardTheme: 'slate', chesscomUser: 'someone', targetRating: 2200 })).toMatchObject({ chesscomUser: 'someone', targetRating: 2200 });
  });
});
