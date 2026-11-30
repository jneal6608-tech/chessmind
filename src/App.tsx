import { lazy, Suspense, useEffect, useState } from 'react';
import { useRoute } from './services/router';
import { TodayPage } from './pages/Today';
import { PlayPage } from './pages/Play';
import { Spinner } from './ui/common';
import { analyzeSoon, subscribeQueue } from './services/analysisQueue';
import { getSettings } from './store/settings';
import { setSound } from './services/sound';
import { startSession, subscribeSync, type SyncStatus } from './sync/session';
import { setAnalysisFlavor } from './engine/browser';
import { startUpdateChecks, subscribeUpdate } from './services/updates';
import { ErrorBoundary } from './ui/ErrorBoundary';

// Heavier screens load on demand.
const TrainPage = lazy(() => import('./pages/Train').then((m) => ({ default: m.TrainPage })));
const PuzzlesPage = lazy(() => import('./pages/Puzzles').then((m) => ({ default: m.PuzzlesPage })));
const TrainingPage = lazy(() => import('./pages/Training').then((m) => ({ default: m.TrainingPage })));
const GamesPage = lazy(() => import('./pages/Games').then((m) => ({ default: m.GamesPage })));
const GameReviewPage = lazy(() => import('./pages/GameReview').then((m) => ({ default: m.GameReviewPage })));
const ProgressPage = lazy(() => import('./pages/Progress').then((m) => ({ default: m.ProgressPage })));
const OpeningsPage = lazy(() => import('./pages/Openings').then((m) => ({ default: m.OpeningsPage })));
const AnalysisPage = lazy(() => import('./pages/Analysis').then((m) => ({ default: m.AnalysisPage })));
const PrinciplesPage = lazy(() => import('./pages/Principles').then((m) => ({ default: m.PrinciplesPage })));
const CoachPage = lazy(() => import('./pages/Coach').then((m) => ({ default: m.CoachPage })));
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })));
const ExamPage = lazy(() => import('./pages/Exam').then((m) => ({ default: m.ExamPage })));
const TransferPage = lazy(() => import('./pages/Transfer').then((m) => ({ default: m.TransferPage })));
const FilmPage = lazy(() => import('./pages/Film').then((m) => ({ default: m.FilmPage })));

const I = {
  today: 'M3 12l9-8 9 8v8a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  play: 'M9 21h8l-1-3H10zM10 17h6l-1-6 2-2-1-4c-1.5-1.5-4.5-1.5-6 0l-1 4 2 2z',
  train: 'M12 3l2.5 6.5L21 10l-5 4.5L17.5 21 12 17.5 6.5 21 8 14.5 3 10l6.5-.5z',
  puzzles: 'M10 3h4v3a2 2 0 104 0V3h3v7h-3a2 2 0 100 4h3v7h-7v-3a2 2 0 10-4 0v3H3v-7h3a2 2 0 100-4H3V3z',
  games: 'M4 19V5m0 14h16M8 15l3-4 3 2 5-6',
  progress: 'M5 20V10m7 10V4m7 16v-7',
  learn: 'M12 3l8 4v6c0 4-3.5 7-8 8-4.5-1-8-4-8-8V7z M9 12l2 2 4-4',
  openings: 'M4 5a2 2 0 012-2h5v18H6a2 2 0 01-2-2zM13 3h5a2 2 0 012 2v14a2 2 0 01-2 2h-5z',
  analysis: 'M4 4h16v16H4zM4 12h16M12 4v16M8 8h.01M16 16h.01',
  coach: 'M4 5h16v11H9l-5 4z M8 9h8M8 12h5',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-1-3-2 .2-1.4-1.4L17 5l-3-1-1 2h-2L10 4 7 5l.4 2-1.4 1.4L4 8.2 3 11l2 1v0l-2 1 1 3 2-.2 1.4 1.4L7 19l3 1 1-2h2l1 2 3-1-.4-2 1.4-1.4 2 .2 1-3z',
};
const NAV = [
  { id: 'today', label: 'Today', icon: I.today },
  { id: 'play', label: 'Play', icon: I.play },
  { id: 'train', label: 'Train', icon: I.train },
  { id: 'puzzles', label: 'Puzzles', icon: I.puzzles },
  { id: 'games', label: 'Games', icon: I.games },
  { id: 'progress', label: 'Progress', icon: I.progress },
  { id: 'learn', label: 'Lessons', icon: I.learn },
  { id: 'openings', label: 'Openings', icon: I.openings },
  { id: 'analysis', label: 'Analysis board', icon: I.analysis },
  { id: 'coach', label: 'Ask the coach', icon: I.coach },
  { id: 'settings', label: 'Settings', icon: I.settings },
];
const MOBILE = ['today', 'play', 'train', 'games', 'progress'];
// Old addresses keep working.
const ALIAS: Record<string, string> = { dashboard: 'today', review: 'games', stats: 'progress', principles: 'learn', training: 'train' };

function Icon({ d, className = '' }: { d: string; className?: string }) {
  return <svg viewBox="0 0 24 24" className={`h-5 w-5 ${className}`} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
}

export function App() {
  const route = useRoute();
  const [page, ...rest] = route;
  const [busy, setBusy] = useState(false);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [update, setUpdate] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => {
    getSettings().then((s) => { setSound(s.sound); setAnalysisFlavor(s.engine); analyzeSoon(); });
    void startSession();
    startUpdateChecks();
    // Ask the browser (Safari on iPhone especially) to keep our data.
    void navigator.storage?.persist?.().catch(() => undefined);
    const a = subscribeQueue((q) => setBusy(!!q.gameId)), b = subscribeSync(setSync), c = subscribeUpdate(setUpdate);
    return () => { a(); b(); c(); };
  }, []);
const active = ALIAS[page] ?? (NAV.some((n) => n.id === page) ? page : 'today');
  useEffect(() => setMore(false), [page]);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => { const on = () => setOnline(true), off = () => setOnline(false); addEventListener('online', on); addEventListener('offline', off); return () => { removeEventListener('online', on); removeEventListener('offline', off); }; }, []);
  // Tab / history title per screen.
  useEffect(() => { const n = NAV.find((x) => x.id === active)?.label; document.title = page === 'review' && rest[0] ? 'Game Review · ChessMind' : n && active !== 'today' ? `${n} · ChessMind` : 'ChessMind'; }, [route.join('/')]);
    let content;
  switch (page) {
    case 'play': content = <PlayPage key={rest.join('/')} route={rest} />; break;
    case 'train': content = <TrainPage route={rest} />; break;
    case 'puzzles': content = <PuzzlesPage key={rest[0] ?? 'home'} route={rest} />; break;
    case 'training': content = rest.length ? <TrainingPage route={rest} /> : <TrainPage route={[]} />; break;
    case 'games': content = <GamesPage />; break;
    case 'review': content = rest[0] ? <GameReviewPage key={rest[0]} id={rest[0]} ply={rest[1]} /> : <GamesPage />; break;
    case 'progress': case 'stats': content = <ProgressPage route={page === 'stats' ? ['stats'] : rest} />; break;
    case 'openings': content = <OpeningsPage route={rest} />; break;
    case 'analysis': content = <AnalysisPage key={rest[0] ?? 'free'} fenParam={rest[0]} />; break;
    case 'learn': case 'principles': content = <PrinciplesPage route={rest} />; break;
    case 'coach': content = <CoachPage key={rest[0] ?? 'free'} fenParam={rest[0]} />; break;
    case 'settings': content = <SettingsPage />; break;
    case 'exam': content = <ExamPage />; break;
    case 'film': content = <FilmPage />; break;
    case 'transfer': case 'backup': content = <TransferPage />; break;
    default: content = <TodayPage />;
  }
  const status = sync?.running ? sync.message : busy ? 'Analysing your games…' : '';
  return (
    <div className="min-h-full lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-ink-800 bg-ink-950/80 backdrop-blur lg:flex">
        <a href="#/today" className="flex items-center gap-2.5 px-5 py-6">
          <img src="./favicon.svg" alt="" className="h-8 w-8" />
          <span className="h-display text-xl tracking-tight">Chess<span className="text-brass-400">Mind</span></span>
        </a>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 scroll-thin">
          {NAV.map((n) => (
            <a key={n.id} href={`#/${n.id}`} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${active === n.id ? 'bg-ink-800 text-brass-300' : 'text-ink-300 hover:bg-ink-850 hover:text-ink-100'}`}>
              <Icon d={n.icon} />{n.label}{n.id === 'games' && (busy || sync?.running) && <span className="ml-auto h-2 w-2 rounded-full bg-brass-400 pulse" title={status} />}
            </a>
          ))}
        </nav>
        <div className="px-5 pb-5 text-[11px] text-ink-500 space-y-1">
          {status && <p className="text-ink-300 flex items-center gap-1.5"><Spinner className="!h-3 !w-3" />{status}</p>}
          {!status && sync?.error && <p className="text-mistake">{sync.error}</p>}
          <p>Stockfish runs on this device. Free, private, works offline.</p>
        </div>
      </aside>
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-ink-800 bg-ink-950/85 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur lg:hidden">
        <a href="#/today" className="flex items-center gap-2"><img src="./favicon.svg" alt="" className="h-7 w-7" /><span className="h-display text-lg">Chess<span className="text-brass-400">Mind</span></span></a>
        <div className="flex items-center gap-3">
          {status && <span className="text-xs text-ink-400 flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-brass-400 pulse" />{sync?.running ? 'syncing' : 'analysing'}</span>}
          <a href="#/settings" aria-label="Settings" className="text-ink-400"><Icon d={I.settings} /></a>
        </div>
      </header>
      {update && (
        <div className="sticky top-0 z-40 flex items-center justify-center gap-3 bg-brass-500 px-4 py-2 text-sm font-semibold text-ink-950">
          A new version of ChessMind is ready. <button className="underline" onClick={() => location.reload()}>Update now</button>
        </div>
      )}
      {!online && <div className="sticky top-0 z-30 bg-ink-800 px-4 py-1.5 text-center text-xs text-ink-200">You're offline. Training and reviews still work; new Chess.com games sync when you're back.</div>}
      <main className="pb-28 lg:pb-8"><ErrorBoundary resetKey={route.join('/')}><Suspense fallback={<div className="p-8"><Spinner /></div>}>{content}</Suspense></ErrorBoundary></main>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-ink-800 bg-ink-950/95 backdrop-blur pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.filter((n) => MOBILE.includes(n.id)).map((n) => (
          <a key={n.id} href={`#/${n.id}`} className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium ${active === n.id ? 'text-brass-300' : 'text-ink-400'}`}><Icon d={n.icon} />{n.label}</a>
        ))}
        <button onClick={() => setMore(!more)} className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium ${more || !MOBILE.includes(active) ? 'text-brass-300' : 'text-ink-400'}`}><Icon d="M5 12h.01M12 12h.01M19 12h.01" />More</button>
      </nav>
      {more && (
        <>
          <div className="fixed inset-0 z-30 lg:hidden" onClick={() => setMore(false)} />
          <div className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 card-hi p-2 lg:hidden fade-in grid grid-cols-2 gap-1">
            {NAV.filter((n) => !MOBILE.includes(n.id)).map((n) => <a key={n.id} href={`#/${n.id}`} className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:bg-ink-800"><Icon d={n.icon} />{n.label}</a>)}
          </div>
        </>
      )}
    </div>
  );
}
