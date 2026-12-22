// Confirms every video still exists and may be embedded:  node scripts/check-videos.mjs
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
const src = readFileSync(new URL('../src/data/videos.ts', import.meta.url), 'utf8');
const ids = [...src.matchAll(/^ {2}\{ id: '([^']+)', title: '((?:\\'|[^'])*)', channel: '((?:\\'|[^'])*)'/gm)].map((m) => ({ id: m[1], title: m[2], channel: m[3].replace(/\\'/g, "'") }));
const curl = (u) => new Promise((ok) => execFile('curl', ['-s', '-m', '20', '-H', 'Accept-Language: en', u], { maxBuffer: 2e7 }, (_e, out) => ok(out ?? '')));
let bad = 0, i = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (i < ids.length) {
    const v = ids[i++];
    // oEmbed answers only for videos that exist and may be embedded.
    let who = ''; try { who = JSON.parse(await curl(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${v.id}`)).author_name; } catch { /* gone or not embeddable */ }
    if (who !== v.channel) { bad++; console.log('CHECK', v.id, v.title, '| author', who || 'none'); }
  }
}));
console.log(`${ids.length} videos, ${bad} to look at`);
process.exit(bad ? 1 : 0);
