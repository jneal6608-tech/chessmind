// The menu: every feature, grouped the way Chess.com players expect.
import type { IconName } from './Icon';

export interface NavLink { label: string; path: string; icon: IconName; sub?: string }
export interface NavItem { id: string; label: string; path: string; icon: IconName; children?: NavLink[] }

export const NAV: NavItem[] = [
  { id: 'today', label: 'Home', path: 'today', icon: 'home' },
  { id: 'play', label: 'Play', path: 'play', icon: 'play', children: [
    { label: 'Play bots', path: 'play', icon: 'bot', sub: 'Nine levels, six styles, Coach mode' },
    { label: 'Nemesis bots', path: 'play/nemesis', icon: 'nemesis', sub: 'They steer into your worst lines' },
    { label: 'Finish what you started', path: 'train/finish', icon: 'flag', sub: 'Win the games you let slip' },
    { label: 'Hold the fort', path: 'train/hold', icon: 'shield', sub: 'Save your worse positions' },
  ] },
  { id: 'puzzles', label: 'Puzzles', path: 'puzzles', icon: 'puzzle', children: [
    { label: 'Solve puzzles', path: 'puzzles/rated', icon: 'puzzle', sub: 'Your level path' },
    { label: 'Puzzle Rush', path: 'puzzles/rush', icon: 'bolt', sub: '3 min, 5 min, Survival' },
    { label: 'Daily puzzle', path: 'puzzles/daily', icon: 'calendar' },
    { label: 'Custom puzzles', path: 'puzzles/custom', icon: 'sliders', sub: 'Pick themes and difficulty' },
    { label: 'Pressure cooker', path: 'puzzles/pressure', icon: 'timer', sub: 'Every puzzle on a low clock' },
    { label: 'Your mistakes', path: 'training/session/mistakes', icon: 'retry', sub: 'From your own games' },
    { label: 'Reviews due', path: 'training/session/review', icon: 'brain', sub: 'Before you forget them' },
    { label: 'Woodpecker', path: 'train/woodpecker', icon: 'cycle', sub: 'One set, faster every cycle' },
  ] },
  { id: 'learn', label: 'Learn', path: 'learn', icon: 'learn', children: [
    { label: 'Lessons', path: 'learn', icon: 'learn', sub: 'Your path, built from your games' },
    { label: 'All courses', path: 'learn/courses', icon: 'books' },
    { label: 'Openings', path: 'openings', icon: 'book' },
    { label: 'Your lines & explorer', path: 'openings/mine', icon: 'tree' },
    { label: 'My repertoire', path: 'openings/repertoire', icon: 'star' },
    { label: 'Endgames', path: 'train/endgames', icon: 'king' },
    { label: 'Videos', path: 'watch', icon: 'video' },
  ] },
  { id: 'train', label: 'Train', path: 'train', icon: 'target', children: [
    { label: 'Your weak spots', path: 'train', icon: 'target' },
    { label: 'Daily challenge', path: 'training/session/daily', icon: 'calendar' },
    { label: 'Calculation', path: 'train/visualize', icon: 'calc' },
    { label: 'Imagination', path: 'train/imagination', icon: 'spark' },
    { label: 'Board vision', path: 'train/vision', icon: 'eye' },
    { label: 'Chess language', path: 'train/language', icon: 'letters' },
    { label: 'Thinking trainer', path: 'train/think', icon: 'brain' },
    { label: 'Blindfold ladder', path: 'train/blind', icon: 'blind' },
    { label: 'Monthly exam', path: 'exam', icon: 'trophy' },
  ] },
  { id: 'games', label: 'Games', path: 'games', icon: 'review', children: [
    { label: 'Game Review', path: 'games', icon: 'review', sub: 'Every game, reviewed' },
    { label: 'Weekly film', path: 'film', icon: 'film', sub: 'Highlights and report card' },
  ] },
  { id: 'progress', label: 'Stats', path: 'progress', icon: 'stats', children: [
    { label: 'Skill ratings', path: 'progress', icon: 'stats' },
    { label: 'Board map', path: 'progress/map', icon: 'map' },
    { label: 'Style & Style Mirror', path: 'progress/style', icon: 'mirror' },
    { label: 'Mistake DNA', path: 'progress/dna', icon: 'dna' },
    { label: 'Insights', path: 'progress/insights', icon: 'bulb' },
    { label: 'Charts', path: 'progress/stats', icon: 'chart' },
  ] },
  { id: 'watch', label: 'Watch', path: 'watch', icon: 'video' },
  { id: 'tools', label: 'Tools', path: 'analysis', icon: 'analysis', children: [
    { label: 'Analysis board', path: 'analysis', icon: 'analysis' },
    { label: 'Ask the coach', path: 'coach', icon: 'chat' },
    { label: 'Move data between devices', path: 'transfer', icon: 'devices' },
    { label: 'Settings', path: 'settings', icon: 'settings' },
  ] },
];

/** The tabs at the bottom on phones. Everything else is under More. */
export const MOBILE_TABS = ['today', 'puzzles', 'play', 'learn'];

/** Which menu entry an address belongs to. */
export function activeNav(route: string[]): string {
  const [p, a] = route;
  if (p === 'train' && (a === 'finish' || a === 'hold')) return 'play';
  if (p === 'train' && a === 'woodpecker') return 'puzzles';
  if (p === 'train' && a === 'endgames') return 'learn';
  if (p === 'training') return a === 'session' && ['mistakes', 'review', 'tactics', 'egtactics'].includes(route[2]) ? 'puzzles' : 'train';
  return ({ dashboard: 'today', today: 'today', review: 'games', film: 'games', stats: 'progress', principles: 'learn', openings: 'learn', analysis: 'tools', coach: 'tools', settings: 'tools', transfer: 'tools', backup: 'tools', exam: 'train' } as Record<string, string>)[p]
    ?? (NAV.some((n) => n.id === p) ? p : 'today');
}
