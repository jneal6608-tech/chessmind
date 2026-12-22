// Explainer videos. Nothing is loaded from YouTube except the preview picture
// until you press play; then its privacy-enhanced player opens in place.
import { useEffect, useState } from 'react';
import type { Video } from '../data/videos';
import { kv } from '../store/db';

/** Skills that have videos of their own. */
export const TRAIN_TOPICS: Record<string, string> = { calculation: 'Calculation', vision: 'Board vision', blindfold: 'Visualisation', thinking: 'Thinking during a game', blunders: 'Stopping blunders', review: 'Reviewing your games', time: 'Using your clock' };
const thumb = (v: Video) => `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`;

/** Which videos you have started, remembered on this device. */
export function useWatched(): [Set<string>, (id: string) => void] {
  const [w, setW] = useState<Set<string>>(new Set());
  useEffect(() => { let live = true; kv.get<string[]>('watched').then((l) => { if (live) setW(new Set(l ?? [])); }); return () => { live = false; }; }, []);
  return [w, (id) => { if (w.has(id)) return; const n = new Set(w).add(id); setW(n); void kv.set('watched', [...n]); }];
}
const Play = ({ size }: { size: number }) => (
  <span className="absolute inset-0 grid place-items-center"><span className="grid place-items-center rounded-full bg-black/70 text-white transition-transform group-hover:scale-110" style={{ width: size, height: size }}><svg viewBox="0 0 24 24" width={size * 0.5} height={size * 0.5} fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg></span></span>
);

export function VideoPlayer({ v, autoplay, onPlay }: { v: Video; autoplay?: boolean; onPlay?: () => void }) {
  const [on, setOn] = useState(!!autoplay);
  const [, watched] = useWatched();
  const [offline, setOffline] = useState(false);
  useEffect(() => setOn(!!autoplay), [v.id]);
  const start = () => { if (!navigator.onLine) { setOffline(true); return; } setOffline(false); setOn(true); watched(v.id); onPlay?.(); };
  return (
    <div>
      <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
        {on ? <iframe className="absolute inset-0 h-full w-full" src={`https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0&playsinline=1`} title={v.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          : <button className="group absolute inset-0" onClick={start} aria-label={`Play ${v.title}`}><img src={thumb(v)} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /><Play size={64} /></button>}
      </div>
      <div className="mt-2 flex items-start justify-between gap-3"><div className="min-w-0"><div className="text-sm font-extrabold leading-snug">{v.title}</div><div className="text-xs text-ink-300">{v.channel} · {v.minutes} min</div></div>
        <a className="shrink-0 text-xs font-bold text-ink-300 hover:text-white" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">On YouTube</a></div>
      {offline && <p className="mt-1 text-sm text-mistake">You're offline. Videos need a connection.</p>}
    </div>
  );
}
/** A row in a list of videos. */
export function VideoRow({ v, onClick, active, seen }: { v: Video; onClick: () => void; active?: boolean; seen?: boolean }) {
  return (
    <button onClick={onClick} aria-current={active} className={`group flex w-full items-center gap-3 rounded-lg p-2 text-left ${active ? 'bg-ink-700' : 'hover:bg-ink-800'}`}>
      <span className="relative aspect-video w-28 shrink-0 overflow-hidden rounded bg-black"><img src={thumb(v)} alt="" loading="lazy" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /><Play size={28} /><span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[10px] font-bold text-white">{v.minutes} min</span></span>
      <span className="min-w-0 flex-1"><span className="line-clamp-2 text-sm font-bold leading-snug">{v.title}</span><span className="block truncate text-xs text-ink-300">{v.channel}{seen ? ' · watched' : ''}</span></span>
    </button>
  );
}
/** A small set of videos for one topic: the first is ready to play, the rest are listed under it. */
export function VideoShelf({ videos, title = 'Watch' }: { videos: Video[]; title?: string }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState(false);
  const [seen] = useWatched();
  useEffect(() => { setI(0); setPicked(false); }, [videos[0]?.id]);
  if (!videos.length) return null;
  return (
    <div>
      {title && <div className="label mb-2">{title}</div>}
      <VideoPlayer key={videos[i].id} v={videos[i]} autoplay={picked} />
      {videos.length > 1 && <div className="mt-2 space-y-0.5">{videos.map((v, k) => k !== i && <VideoRow key={v.id} v={v} seen={seen.has(v.id)} onClick={() => { setI(k); setPicked(true); }} />)}</div>}
    </div>
  );
}
