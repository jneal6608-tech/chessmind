// Turns the service worker template into the file that ships (used by vite.config.ts and the tests).
export interface WorkerValues { version: string; /** Changes only when the puzzles change. */ lib: string; core: string[]; extra: string[] }
export function fillWorker(template: string, v: WorkerValues): string {
  const put: Record<string, unknown> = { __VERSION__: v.version, __LIB__: v.lib, __CORE_FILES__: v.core, __LIB_FILES__: v.extra };
  return Object.entries(put).reduce((s, [k, x]) => s.replace(k, () => JSON.stringify(x)), template);
}
