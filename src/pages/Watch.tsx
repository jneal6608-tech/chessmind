// WATCH: every explainer video in one place, with the ones for your weak spots first.
import { useMemo, useState } from 'react';
import { Page, Spinner, Segmented } from '../ui/common';
import { VIDEOS, videosFor, videosForAny, type Video } from '../data/videos';
import { VideoPlayer, VideoRow, useWatched, TRAIN_TOPICS } from '../ui/Video';
import { useAppData, type AppData } from '../services/data';
import { useCoach, type CoachState } from '../services/coach';
import { weakThemes } from '../training/weakThemes';
import { THEME_LABEL, WEAKNESS } from '../training/themes';
import { PRINCIPLES, principlesFor, PRINCIPLE_BY_ID } from '../data/principles';
import { COURSE_BY_ID } from '../data/repertoire';
import { go } from '../services/router';

/** What a video goes with in the app, so you can practise it straight away. */
function practiceFor(v: Video): { label: string; path: string }[] {
  return v.topics.map((t) => {
    const [k, id] = t.split(':');
    if (k === 'lesson') return { label: `Lesson: ${PRINCIPLE_BY_ID.get(id)?.title ?? id}`, path: `learn/lesson/${id}` };
    if (k === 'opening') return { label: `Learn the ${COURSE_BY_ID.get(id)?.name ?? id}`, path: `openings/course/${id}` };
    if (k === 'endgame') return { label: `Practise: ${THEME_LABEL[id]}`, path: 'train/endgames' };
    if (k === 'tactic') return { label: `${THEME_LABEL[id]} puzzles`, path: `puzzles/theme/${id}` };
    return { label: TRAIN_TOPICS[id], path: ({ calculation: 'train/visualize', vision: 'train/vision', blindfold: 'train/blind', thinking: 'train/think', blunders: 'training/session/mistakes', review: 'games', time: 'puzzles/pressure' } as Record<string, string>)[id] };
  }).slice(0, 3);
}
/** Videos that answer what your games say you need, most needed first, and why. */
export function videosForYou(data: AppData, coach: CoachState): { v: Video; why: string }[] {
  const out: { v: Video; why: string }[] = [];
  const add = (vs: Video[], why: string) => { const v = vs.find((x) => !out.some((o) => o.v === x)); if (v) out.push({ v, why }); };
  for (const w of weakThemes(coach.skills, data.attempts, 3)) add(videosFor(`tactic:${w.theme}`), `${w.label} is a weak spot`);
  for (const w of data.profile.top) {
    const les = principlesFor([w.key]);
    add([...videosForAny(les.map((p) => `lesson:${p.id}`)), ...videosForAny((WEAKNESS[w.key]?.train ?? []).map((t) => `tactic:${t}`))], `For your weakness: ${WEAKNESS[w.key]?.label ?? w.label}`);
  }
  if (!out.length) { add(videosFor('train:blunders'), 'A good first video'); add(videosFor('lesson:opening-tempo'), 'Openings start here'); add(videosFor('train:thinking'), 'What to think about on each move'); }
  return out.slice(0, 6);
}

export function WatchPage({ route }: { route: string[] }) {
  const [data] = useAppData();
  const coach = useCoach(data);
  const [tab, setTab] = useState<'you' | 'openings' | 'strategy' | 'tactics' | 'endgames' | 'skills'>('you');
  const [q, setQ] = useState('');
  const [seen, mark] = useWatched();
  const [played, setPlayed] = useState(false);
  const mine = useMemo(() => (data && coach ? videosForYou(data, coach) : []), [data, coach]);
  if (!data || !coach) return <Page title="Watch" icon="video"><Spinner /></Page>;
  const cur = VIDEOS.find((v) => v.id === route[0]) ?? mine[0].v;
  const kind = { openings: 'opening:', strategy: 'lesson:', tactics: 'tactic:', endgames: 'endgame:', skills: 'train:' };
  const order = new Map(PRINCIPLES.map((p, i) => [p.id, i]));
  const words = q.trim().toLowerCase();
  const list: { v: Video; why?: string }[] = words
    ? VIDEOS.filter((v) => (v.title + ' ' + v.channel + ' ' + practiceFor(v).map((p) => p.label).join(' ')).toLowerCase().includes(words)).map((v) => ({ v }))
    : tab === 'you' ? mine
    : VIDEOS.filter((v) => v.topics.some((t) => t.startsWith(kind[tab]))).sort((a, b) => (tab === 'strategy' ? (order.get(a.topics[0].slice(7)) ?? 99) - (order.get(b.topics[0].slice(7)) ?? 99) : 0)).map((v) => ({ v }));
  const open = (v: Video) => { mark(v.id); setPlayed(true); go(`watch/${v.id}`); };
  return (
    <Page title="Watch" icon="video" subtitle="Lessons from well-known chess teachers on YouTube, matched to what you are working on.">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="card p-3 sm:p-4 lg:sticky lg:top-6">
          <VideoPlayer key={cur.id} v={cur} autoplay={played} onPlay={() => mark(cur.id)} />
          <div className="mt-3 flex flex-wrap gap-2">{practiceFor(cur).map((p) => <button key={p.path + p.label} className="btn btn-sm" onClick={() => go(p.path)}>{p.label}</button>)}</div>
        </div>
        <div className="card p-3">
          <input className="input" type="search" placeholder="Search videos" aria-label="Search videos" value={q} onChange={(e) => setQ(e.target.value)} />
          {!words && <div className="mt-2"><Segmented value={tab} onChange={setTab} options={[{ value: 'you', label: 'For you' }, { value: 'openings', label: 'Openings' }, { value: 'strategy', label: 'Strategy' }, { value: 'tactics', label: 'Tactics' }, { value: 'endgames', label: 'Endgames' }, { value: 'skills', label: 'Skills' }]} /></div>}
          <div className="mt-2 max-h-none space-y-0.5 lg:max-h-[70vh] lg:overflow-y-auto scroll-thin">
            {list.map(({ v, why }) => <div key={v.id}>{why && <div className="px-2 pt-2 text-xs font-bold text-brass-300">{why}</div>}<VideoRow v={v} active={v.id === cur.id} seen={seen.has(v.id)} onClick={() => open(v)} /></div>)}
            {!list.length && <p className="p-4 text-sm text-ink-300">No videos match "{q}".</p>}
          </div>
        </div>
      </div>
    </Page>
  );
}
