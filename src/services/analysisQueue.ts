// Background analysis of finished and imported games. Runs one game at a time
// on the analysis engine, saves the review, and turns mistakes into exercises.
import { games, exercises } from '../store/db';
import { analysisEngine } from '../engine/browser';
import { reviewGame, ANALYSIS_VERSION } from '../analysis/review';
import { exercisesFromGame } from '../training/fromGames';
import { getSettings } from '../store/settings';

export interface QueueStatus { gameId: string | null; done: number; total: number; pending: number; error?: string; /** Estimated time left for the whole queue (ms). */ etaMs?: number; paused?: boolean }
let status: QueueStatus = { gameId: null, done: 0, total: 0, pending: 0 };
const subs = new Set<(s: QueueStatus) => void>();
const set = (s: Partial<QueueStatus>) => { status = { ...status, ...s }; subs.forEach((f) => f(status)); };
export function subscribeQueue(f: (s: QueueStatus) => void) { subs.add(f); f(status); return () => { subs.delete(f); }; }
export const queueStatus = () => status;

let running = false;
// Measured speed (ms per position) so the queue can say how long is left.
let msPerPos = 0;
let pendingPositions = 0;
// Paused while you play a game against the bot, so the phone's CPU goes to your opponent.
let paused = false;
let wake: (() => void) | null = null;
export function setAnalysisPaused(p: boolean) { paused = p; set({ paused: p }); if (!p) { wake?.(); wake = null; } }
const waitIfPaused = () => (paused ? new Promise<void>((r) => { wake = r; }) : Promise.resolve());
/** Re-analyse every game (e.g. after switching to the full engine or a deeper setting). */
export async function reanalyzeAll() {
  const all = await games.all();
  await games.putMany(all.filter((g) => g.analysis).map((g) => ({ ...g, analysis: { ...g.analysis!, version: 0 } })));
  void run();
}
const priority: string[] = [];
export function analyzeSoon(id?: string) {
  if (id && !priority.includes(id)) priority.unshift(id);
  void run();
}

async function run() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const all = await games.all();
      const todo = all.filter((g) => !g.analysis || g.analysis.version < ANALYSIS_VERSION).sort((a, b) => b.date - a.date);
      if (!todo.length) { set({ gameId: null, pending: 0, etaMs: undefined }); break; }
      await waitIfPaused();
      const pi = priority.map((id) => todo.find((g) => g.id === id)).find(Boolean);
      const g = pi ?? todo[0];
      priority.splice(priority.indexOf(g.id), 1);
      pendingPositions = todo.reduce((t, x) => t + x.moves.length + 1, 0);
      set({ gameId: g.id, done: 0, total: g.moves.length + 1, pending: todo.length, error: undefined, etaMs: msPerPos ? msPerPos * pendingPositions : undefined });
      const t0 = Date.now();
      const { analysisDepth } = await getSettings();
      try {
        const analysis = await reviewGame(g, analysisEngine, analysisDepth, (p) => {
          const speed = p.done ? (Date.now() - t0) / p.done : msPerPos;
          set({ done: p.done, total: p.total, etaMs: speed ? speed * Math.max(0, pendingPositions - p.done) : undefined });
        });
        const took = (Date.now() - t0) / (g.moves.length + 1);
        msPerPos = msPerPos ? msPerPos * 0.6 + took * 0.4 : took;
        const fresh = await games.get(g.id);
        if (!fresh) continue; // deleted meanwhile
        await games.put({ ...fresh, analysis });
        await exercises.putMany(exercisesFromGame({ ...fresh, analysis }));
      } catch (e) {
        set({ error: `Analysis failed: ${(e as Error).message}` });
        break;
      }
    }
  } finally {
    running = false;
  }
}

/** "about 3 min left" */
export function etaText(ms?: number) {
  if (!ms || ms < 5000) return '';
  const m = Math.round(ms / 60000);
  return m < 1 ? 'under a minute left' : `about ${m} min left`;
}
