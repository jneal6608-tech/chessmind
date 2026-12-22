// TRAIN: every trainer in one place, each with your rating on it.
import { useMemo, useState, type ReactNode } from 'react';
import { MiniBoard } from '../ui/MiniBoard';
import { Icon, type IconName } from '../ui/Icon';
import { CoachSays } from '../ui/Coach';
import { Page, Spinner, Segmented, Empty } from '../ui/common';
import { useAppData, type AppData } from '../services/data';
import { useCoach } from '../services/coach';
import { Tile } from '../ui/coachUi';
import { go } from '../services/router';
import { VisionDrills } from '../ui/drills/Vision';
import { LanguageDrills } from '../ui/drills/Language';
import { VisualizeDrills, ThinkingTrainer, BlindfoldLadder } from '../ui/drills/Calc';
import { ImaginationDrills } from '../ui/drills/Imagination';
import { WoodpeckerTrainer } from '../ui/drills/Woodpecker';
import { Solver } from '../ui/Solver';
import { THEORY_ENDGAMES } from '../data/endgames';
import { themeRatings } from '../training/srs';
import { endgameKind } from '../analysis/endgames';
import type { Exercise } from '../training/types';
import { scoreFor } from '../analysis/strength';
import { colorName } from '../chess/util';

export function TrainPage({ route }: { route: string[] }) {
  const [data] = useAppData();
  const coach = useCoach(data);
  if (!data || !coach) return <Page title="Train"><Spinner /></Page>;
  const theme = data.settings.boardTheme;
  switch (route[0]) {
    case 'vision': return <VisionDrills theme={theme} initial={route[1]} />;
    case 'language': return <LanguageDrills theme={theme} initial={route[1]} />;
    case 'visualize': case 'calculation': return <VisualizeDrills theme={theme} horizon={coach.horizon.horizon} />;
    case 'imagination': return <ImaginationDrills theme={theme} initial={route[1]} />;
    case 'think': return <ThinkingTrainer theme={theme} />;
    case 'blind': return <BlindfoldLadder theme={theme} />;
    case 'woodpecker': return <WoodpeckerTrainer data={data} />;
    case 'endgames': return <Endgames data={data} />;
    case 'finish': return <FinishHold data={data} mode="finish" />;
    case 'hold': return <FinishHold data={data} mode="hold" />;
  }
  const r = (k: string) => coach.skills.core.find((s) => s.key === k)?.rating ?? null;
  const tr = themeRatings(data.attempts, coach.skills.anchor.rating);
  const due = data.exercises.filter((e) => { const c = data.cards.get(e.id); return c && c.due <= Date.now(); }).length;
  const T = (icon: IconName, title: string, sub: string, path: string, value?: number | string | null) => <Tile key={title} icon={icon} title={title} sub={sub} value={value ?? undefined} onClick={() => go(path)} />;
  const top = coach.weaknesses[0];
  return (
    <Page title="Train" icon="target" subtitle="Every trainer, with your rating on it. Ratings come from your games and your training, and move after every answer.">
      <div className="card mb-6 flex flex-wrap items-center gap-4 p-4 sm:p-5">
        <div className="min-w-0 flex-1 basis-72"><CoachSays size={64} text={top ? `Start here: ${top.title}. ${top.detail}` : 'Play or sync a few games and I will build training from your own mistakes. Until then, pick anything below.'} /></div>
        <button className="btn btn-primary btn-lg w-full sm:w-auto" onClick={() => go(top?.action.path ?? 'training/session/weakness')}>{top ? 'Train my weak spot' : 'Start training'}</button>
      </div>
      <Group title="Mind and board">
        {T('eye', 'Board vision', 'Coordinates, memory, loose pieces, knight routes', 'train/vision', r('vision'))}
        {T('spark', 'Imagination', 'Brilliant hunt, candidate storm, what do they want', 'train/imagination', r('imagination'))}
        {T('calc', 'Calculation', 'See the line in your head, count the captures', 'train/visualize', r('calculation'))}
        {T('brain', 'Thinking trainer', 'Your candidates, then their best reply', 'train/think', tr.think)}
        {T('blind', 'Blindfold ladder', 'Puzzles while the pieces fade', 'train/blind')}
        {T('letters', 'Chess language', `Level ${coach.language.level}: ${coach.language.label}`, 'train/language', coach.language.rating)}
      </Group>
      <Group title="From your games">
        {T('retry', 'Your mistakes', 'Every serious mistake becomes a position to solve', 'training/session/mistakes')}
        {T('cycle', 'Reviews due', 'Missed positions come back until they stick', 'training/session/review', due)}
        {T('flag', 'Finish what you started', 'Winning positions from your games: win them now', 'train/finish', r('conversion'))}
        {T('shield', 'Hold the fort', 'Worse positions from your games: save them', 'train/hold', r('defense'))}
        {T('dna', 'Mistake DNA', coach.habits[0] ? coach.habits[0].name : 'Your personal habits', coach.habits[0] ? `training/session/habit/${coach.habits[0].id}` : 'progress/dna')}
        {T('map', 'Board map drills', 'Your weakest squares, files and wings', 'progress/map')}
        {T('nemesis', 'Nemesis bots', 'They steer into your worst openings', 'play/nemesis')}
        {T('film', 'Weekly film', 'Your highlights and report card', 'film')}
      </Group>
      <Group title="Tactics, endgames and tests">
        {T('puzzle', 'Puzzles', 'Rated, Rush, Pressure cooker, themes', 'puzzles', coach.puzzles.rating)}
        {T('calendar', 'Daily challenge', 'A short mixed session for today', 'training/session/daily')}
        {T('cycle', 'Woodpecker cycles', 'One set, again and again, faster each time', 'train/woodpecker')}
        {T('king', 'Endgames', 'Play out the positions everyone should know', 'train/endgames', r('endgame'))}
        {T('trophy', 'Monthly exam', 'Test every skill once a month', 'exam')}
      </Group>
    </Page>
  );
}
const Group = ({ title, children }: { title: string; children: ReactNode }) => <section className="mb-6"><h2 className="mb-2 text-lg font-extrabold">{title}</h2><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div></section>;

function Endgames({ data }: { data: AppData }) {
  const [sel, setSel] = useState<string | null>(null);
  const theory = data.exercises.filter((e) => e.source === 'theory' && e.kind === 'endgame');
  const ex = theory.find((e) => e.id === sel);
  if (ex) return <Solver ex={ex} mode="endgame" title={ex.title} icon="king" back={() => setSel(null)} onNext={() => setSel(null)} />;
  const solved = new Set(data.attempts.filter((a) => a.success).map((a) => a.exerciseId));
  return (
    <Page title="Endgames" icon="king" subtitle="Positions every strong player knows. Play them against Stockfish until you reach the goal."
      actions={<><button className="btn" onClick={() => go('training/session/endgame')}>Mixed session</button><button className="btn" onClick={() => go('training/session/egtactics')}>Tactics and studies</button><button className="btn" onClick={() => go('learn/cat/Endgames')}>Lessons</button></>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {THEORY_ENDGAMES.map((t) => {
          const id = `theory-${t.id}`, k = endgameKind(t.fen);
          return (
            <button key={t.id} onClick={() => setSel(id)} className="card flex flex-col overflow-hidden text-left">
              <MiniBoard fen={t.fen} orientation={t.fen.split(' ')[1] === 'b' ? 'black' : 'white'} coords={false} theme={data.settings.boardTheme} />
              <span className="block p-3"><span className="flex items-start justify-between gap-2 font-extrabold leading-tight">{t.title}{solved.has(id) && <Icon name="check" size={20} />}</span>
                <span className="mt-1 block text-xs text-ink-300">{t.goal === 'win' ? 'Win it' : 'Hold the draw'}, about {t.rating}{k ? `. ${k.label}` : ''}</span></span>
            </button>
          );
        })}
      </div>
    </Page>
  );
}

/** Positions from your own games, played out to the end against Stockfish. */
function FinishHold({ data, mode }: { data: AppData; mode: 'finish' | 'hold' }) {
  const list = useMemo(() => {
    const out: Exercise[] = [];
    for (const g of data.games.filter((x) => x.analysis).slice(-60)) {
      const sign = g.userColor === 'w' ? 1 : -1;
      const mine = g.analysis!.moves.filter((m) => m.color === g.userColor);
      const pick = mode === 'finish'
        ? mine.find((m) => m.evalBefore * sign >= 300 && m.evalBefore * sign < 900 && scoreFor(g) !== 1 && m.winLoss >= 10) ?? mine.find((m) => m.evalBefore * sign >= 350 && m.evalBefore * sign < 800)
        : mine.find((m) => m.evalBefore * sign <= -60 && m.evalBefore * sign >= -220 && m.winLoss >= 8);
      if (!pick) continue;
      out.push({ id: `${mode}-${g.id}-${pick.ply}`, source: 'game', kind: 'endgame', theme: mode === 'finish' ? 'eg_conversion' : 'eg_draw', fen: pick.fenBefore, solution: [pick.bestUci], rating: 1400, phase: pick.phase,
        prompt: mode === 'finish' ? 'You were winning here. Win it this time.' : 'You were worse here. Hold it this time: a draw is a success.', explanation: pick.tags[0]?.why ?? '', goal: mode === 'finish' ? 'win' : 'draw',
        title: `${colorName(g.userColor)} vs ${g.opponent.name}, move ${Math.floor(pick.ply / 2) + 1}`, gameId: g.id, ply: pick.ply });
    }
    return out.reverse();
  }, [data.games.length, mode]);
  const [i, setI] = useState(0);
  const [filter, setFilter] = useState<'all' | 'endgame'>('all');
  const shown = list.filter((e) => filter === 'all' || e.phase === 'endgame');
  if (!shown.length) return <Page title={mode === 'finish' ? 'Finish what you started' : 'Hold the fort'}><Empty>No positions like this in your analysed games yet. They appear as your Chess.com games are analysed.</Empty></Page>;
  const ex = shown[Math.min(i, shown.length - 1)];
  return (
    <Solver key={ex.id} ex={ex} mode={mode} onNext={() => setI((i + 1) % shown.length)} title={mode === 'finish' ? 'Finish what you started' : 'Hold the fort'} icon={mode === 'finish' ? 'flag' : 'shield'} back="play"
      right={<span className="text-sm text-ink-300 tabular-nums">{i + 1}/{shown.length}</span>}
      progress={<div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold">{ex.title}</span><Segmented value={filter} onChange={(v) => { setFilter(v); setI(0); }} options={[{ value: 'all', label: 'All' }, { value: 'endgame', label: 'Endgames' }]} /></div>} />
  );
}
