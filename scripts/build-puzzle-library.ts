// Builds public/puzzles/ from the Lichess puzzle database (CC0, database.lichess.org):
//   zstdcat lichess_db_puzzle.csv.zst | npx tsx scripts/build-puzzle-library.ts
// Keeps well-tested puzzles only and balances every rating band across themes.
// One line per puzzle: id|position before the opponent's move|moves|rating|tag letters
import { mkdirSync, writeFileSync } from 'node:fs';
import readline from 'node:readline';
import { TAG_CODE, COURSE_TAGS, themeOfTags, BAND_MIN, BAND_MAX, BAND_STEP } from '../src/training/libraryThemes';

const PER_BAND = 1700, PER_OPENING = 80;
interface P { id: string; line: string; theme: string; rating: number; score: number }
const bands = new Map<number, Map<string, P[]>>();
const byTag = new Map<string, P[]>();
const wanted = new Map<string, string[]>();
for (const [course, tags] of Object.entries(COURSE_TAGS)) for (const t of tags) wanted.set(t, [...(wanted.get(t) ?? []), course]);

for await (const l of readline.createInterface({ input: process.stdin })) {
  const [id, fen, moves, ratingS, devS, popS, playsS, tagS, , openS] = l.split(',');
  if (Number.isNaN(Number(ratingS))) continue;
  const rating = Number(ratingS), plays = Number(playsS), pop = Number(popS);
  if (rating < BAND_MIN || rating >= BAND_MAX + BAND_STEP || pop < 90 || plays < 1000 || Number(devS) > 90) continue;
  const tags = tagS.split(' ');
  if (moves.split(' ').length > 14) continue;
  const p: P = { id, theme: themeOfTags(tags), rating, score: pop * 100 + Math.log10(plays), line: [id, fen.replace(/ \d+ \d+$/, ''), moves, rating, tags.map((t) => TAG_CODE[t] ?? '').join('')].join('|') };
  const b = BAND_MIN + Math.floor((rating - BAND_MIN) / BAND_STEP) * BAND_STEP;
  const m = bands.get(b) ?? bands.set(b, new Map()).get(b)!;
  (m.get(p.theme) ?? m.set(p.theme, []).get(p.theme)!).push(p);
  if (openS && tags.some((t) => t === 'opening' || t === 'middlegame')) for (const t of openS.trim().split(' ')) for (const c of new Set(wanted.get(t) ?? [])) (byTag.get(c) ?? byTag.set(c, []).get(c)!).push(p);
}
mkdirSync('public/puzzles', { recursive: true });
let total = 0;
for (const [b, m] of [...bands].sort((x, y) => x[0] - y[0])) {
  const queues = [...m.values()].map((q) => q.sort((x, y) => y.score - x.score));
  const out: P[] = [];
  for (let i = 0; out.length < PER_BAND && queues.some((q) => q.length > i); i++) for (const q of queues) if (q[i] && out.length < PER_BAND) out.push(q[i]);
  writeFileSync(`public/puzzles/${b}.txt`, out.map((p) => p.line).join('\n'));
  total += out.length;
  console.log(b, out.length, [...m.entries()].map(([t, q]) => `${t}:${Math.min(q.length, Math.ceil(PER_BAND / m.size))}`).join(' '));
}
for (const c of Object.keys(COURSE_TAGS)) {
  const seen = new Set<string>();
  const all = (byTag.get(c) ?? []).filter((p) => p.rating <= 2300 && !seen.has(p.id) && seen.add(p.id)).sort((x, y) => x.rating - y.rating);
  // Best-liked puzzle from each slice of the rating range, so there is something for every level.
  const n = Math.min(PER_OPENING, all.length), out: P[] = [];
  for (let i = 0; i < n; i++) out.push(all.slice(Math.floor((i * all.length) / n), Math.floor(((i + 1) * all.length) / n)).sort((x, y) => y.score - x.score)[0]);
  if (out.length < 20) { console.log('few puzzles for', c, out.length); if (!out.length) continue; }
  writeFileSync(`public/puzzles/opening-${c}.txt`, out.map((p) => p.line).join('\n'));
  total += out.length;
}
console.log('total', total);
