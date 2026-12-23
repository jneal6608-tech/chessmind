import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useRoute } from './services/router';
import { TodayPage } from './pages/Today';
import { PlayPage } from './pages/Play';
import { Spinner } from './ui/common';
import { analyzeSoon, subscribeQueue } from './services/analysisQueue';
import { getSettings } from './store/settings';
import { setSound } from './services/sound';
import { startSession, subscribeSync, type SyncStatus } from './sync/session';
import { setAnalysisFlavor, fullEngineAvailable } from './engine/browser';
import { startUpdateChecks, subscribeUpdate } from './services/updates';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { NAV, MOBILE_TABS, activeNav } from './ui/nav';
import { Icon } from './ui/Icon';
import { boardPrefs } from './ui/Board';

// Heavier screens load on demand.
const TrainPage = lazy(() => import('./pages/Train').then((m) => ({ default: m.TrainPage })));
const PuzzlesPage = lazy(() => import('./pages/Puzzles').then((m) => ({ default: m.PuzzlesPage })));
const TrainingPage = lazy(() => import('./pages/Training').then((m) => ({ default: m.TrainingPage })));
const GamesPage = lazy(() => import('./pages/Games').then((m) => ({ default: m.GamesPage })));
const GameReviewPage = lazy(() => import('./pages/GameReview').then((m) => ({ default: m.GameReviewPage })));
const ProgressPage = lazy(() => import('./pages/Progress').then((m) => ({ default: m.ProgressPage })));
const OpeningsPage = lazy(() => import('./pages/openings').then((m) => ({ default: m.OpeningsPage })));
const AnalysisPage = lazy(() => import('./pages/Analysis').then((m) => ({ default: m.AnalysisPage })));
const LearnPage = lazy(() => import('./pages/Learn').then((m) => ({ default: m.LearnPage })));
const CoachPage = lazy(() => import('./pages/Coach').then((m) => ({ default: m.CoachPage })));
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })));
const ExamPage = lazy(() => import('./pages/Exam').then((m) => ({ default: m.ExamPage })));
const TransferPage = lazy(() => import('./pages/Transfer').then((m) => ({ default: m.TransferPage })));
const WatchPage = lazy(() => import('./pages/Watch').then((m) => ({ default: m.WatchPage })));
const FilmPage = lazy(() => import('./pages/Film').then((m) => ({ default: m.FilmPage })));

function Shell({ active, status, error, update, online, syncing, children }: { active: string; status: string; error?: string; update: boolean; online: boolean; syncing: boolean; children: ReactNode }) {
  const [fly, setFly] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const hash = useRoute().join('/');
  useEffect(() => { setMore(false); setFly(null); }, [hash]);
  return (
    <div className="min-h-full lg:pl-[var(--menu)]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[var(--menu)] flex-col bg-ink-850 lg:flex" onMouseLeave={() => setFly(null)}>
        <a href="#/today" className="flex items-center gap-1.5 px-3 pb-3 pt-4" aria-label="ChessMind home">
          <Icon name="play" size={28} /><span className="text-[1.15rem] font-black tracking-tight text-white">ChessMind</span>
        </a>
        <nav className="flex-1" aria-label="Main menu">
          {NAV.map((n) => (
            <div key={n.id} className="relative" onMouseEnter={() => setFly(n.id)}>
              <a href={`#/${n.path}`} onFocus={() => setFly(n.id)} aria-current={active === n.id ? 'page' : undefined} className={`flex items-center gap-2.5 px-3 py-2.5 text-[.98rem] font-extrabold ${active === n.id || fly === n.id ? 'bg-ink-900 text-white' : 'text-ink-200 hover:text-white'}`}>
                <Icon name={n.icon} size={26} />{n.label}
                {n.id === 'games' && syncing && <span className="ml-auto h-2 w-2 rounded-full bg-brass-400 pulse" title={status} />}
              </a>
              {fly === n.id && n.children && (
                <div className="fly">
                  {n.children.map((c) => (
                    <a key={c.path + c.label} href={`#/${c.path}`} className="flex items-center gap-3 rounded-md px-2.5 py-2 hover:bg-ink-800">
                      <Icon name={c.icon} size={26} /><span className="min-w-0"><span className="block text-sm font-extrabold text-ink-100">{c.label}</span>{c.sub && <span className="block truncate text-xs text-ink-400">{c.sub}</span>}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
        <div className="space-y-2 px-3 pb-3 text-[11px] leading-snug text-ink-400">
          {status && <p className="flex items-start gap-1.5 text-ink-300"><Spinner className="!h-3 !w-3 mt-0.5 shrink-0" />{status}</p>}
          {!status && error && <p className="text-mistake">{error}</p>}
          <a href="#/settings" className="flex items-center gap-2 py-1 text-sm font-bold text-ink-300 hover:text-white"><Icon name="settings" size={18} />Settings</a>
        </div>
      </aside>
      <header className="sticky top-0 z-20 flex items-center justify-between bg-ink-900 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] lg:hidden">
        <a href="#/today" className="flex items-center gap-1.5"><Icon name="play" size={26} /><span className="text-lg font-black text-white">ChessMind</span></a>
        <div className="flex items-center gap-3">
          {status && <span className="flex items-center gap-1.5 text-xs text-ink-300"><span className="h-2 w-2 rounded-full bg-brass-400 pulse" />{status.startsWith('Analysing') ? 'analysing' : 'syncing'}</span>}
          <a href="#/settings" aria-label="Settings" className="p-1"><Icon name="settings" size={22} /></a>
        </div>
      </header>
      {update && (
        <div className="sticky top-0 z-40 flex items-center justify-center gap-3 bg-brass-600 px-4 py-2 text-sm font-bold text-white">
          A new version of ChessMind is ready. <button className="underline" onClick={() => location.reload()}>Update now</button>
        </div>
      )}
      {!online && <div className="bg-ink-900 px-4 py-1.5 text-center text-xs text-ink-200">You're offline. Training and reviews still work. Videos, the opening explorer and new Chess.com games need a connection.</div>}
      <main className="pb-24 lg:pb-0">{children}</main>
      <nav aria-label="Main menu" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 bg-ink-900 pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.filter((n) => MOBILE_TABS.includes(n.id)).sort((x, y) => MOBILE_TABS.indexOf(x.id) - MOBILE_TABS.indexOf(y.id)).map((n) => (
          <a key={n.id} href={`#/${n.path}`} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold ${active === n.id && !more ? 'text-white' : 'text-ink-400 [&>svg]:opacity-70'}`}><Icon name={n.icon} size={26} />{n.label}</a>
        ))}
        <button onClick={() => setMore(!more)} aria-expanded={more} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold ${more || !MOBILE_TABS.includes(active) ? 'text-white' : 'text-ink-400'}`}><Icon name="more" size={26} />More</button>
      </nav>
      {more && (
        <div className="fixed inset-0 z-30 overflow-y-auto bg-page px-4 pb-28 pt-[max(1rem,env(safe-area-inset-top))] lg:hidden fade-in">
          {NAV.filter((n) => n.children).map((n) => (
            <section key={n.id} className="mb-5">
              <h2 className="mb-1.5 text-lg font-extrabold">{n.label}</h2>
              <div className="grid grid-cols-2 gap-2">{n.children!.map((c) => <a key={c.path + c.label} href={`#/${c.path}`} onClick={() => setMore(false)} className="card flex items-center gap-2.5 p-2.5 text-sm font-bold leading-tight"><Icon name={c.icon} size={26} />{c.label}</a>)}</div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export function App() {
  const route = useRoute();
  const [page, ...rest] = route;
  const [busy, setBusy] = useState(false);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [update, setUpdate] = useState(false);
  useEffect(() => {
    getSettings().then(async (s) => { setSound(s.sound); boardPrefs.coords = s.coordsPlace;
      if (s.engine === 'full' && await fullEngineAvailable()) setAnalysisFlavor('full'); // offline without it: the small engine still reviews
      analyzeSoon(); });
    void startSession();
    startUpdateChecks();
    // Ask the browser (Safari on iPhone especially) to keep our data.
    void navigator.storage?.persist?.().catch(() => undefined);
    const a = subscribeQueue((q) => setBusy(!!q.gameId)), b = subscribeSync(setSync), c = subscribeUpdate(setUpdate);
    return () => { a(); b(); c(); };
  }, []);
  const active = activeNav(route);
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
    case 'learn': case 'principles': content = <LearnPage route={rest} />; break;
    case 'coach': content = <CoachPage key={rest[0] ?? 'free'} fenParam={rest[0]} />; break;
    case 'settings': content = <SettingsPage />; break;
    case 'watch': content = <WatchPage route={rest} />; break;
    case 'exam': content = <ExamPage />; break;
    case 'film': content = <FilmPage />; break;
    case 'transfer': case 'backup': content = <TransferPage />; break;
    default: content = <TodayPage />;
  }
  const status = sync?.running ? sync.message : busy ? 'Analysing your games…' : '';
  return (
    <Shell active={active} status={status} error={sync?.error} update={update} online={online} syncing={busy || !!sync?.running}>
      <ErrorBoundary resetKey={route.join('/')}><Suspense fallback={<div className="p-8"><Spinner /></div>}>{content}</Suspense></ErrorBoundary>
    </Shell>
  );
}
