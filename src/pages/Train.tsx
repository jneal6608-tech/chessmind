// TRAIN: every trainer in one place, each with your rating on it.
import { useMemo, useState } from 'react';
import { Page, Card, Spinner, Segmented, Empty } from '../ui/common';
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
  const r = (k: string) => coach.skills.core.find((s) => s.key === k)?.rating ?? '—';
  const tr = themeRatings(data.attempts, coach.skills.anchor.rating);
  const due = data.exercises.filter((e) => { const c = data.cards.get(e.id); return c && c.due <= Date.now(); }).length;
  return (
    <Page title="Train" subtitle="Every trainer, with your rating on it. Ratings come from your games and your training; they update after every answer.">
      <h2 className="label mb-2">From your games</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile accent icon="🎯" title="Your weak spots" sub={coach.weaknesses[0] ? `Now: ${coach.weaknesses[0].title}` : 'Built from your mistakes'} onClick={() => go(coach.weaknesses[0]?.action.path ?? 'training/session/weakness')} />
        <Tile icon="🔁" title="Your mistakes" sub="Every serious mistake becomes a position to solve." onClick={() => go('training/session/mistakes')} />
        <Tile icon="🧠" title="Reviews due" sub="Spaced repetition." value={due} onClick={() => go('training/session/review')} />
        <Tile icon="📅" title="Daily challenge" sub="A short mixed session for today." onClick={() => go('training/session/daily')} />
        <Tile icon="🏁" title="Finish what you started" sub="Winning positions from your games: convert them vs Stockfish." value={r('conversion')} onClick={() => go('train/finish')} />
        <Tile icon="🛡️" title="Hold the fort" sub="Worse positions from your games: save them vs Stockfish." value={r('defense')} onClick={() => go('train/hold')} />
        <Tile icon="🧬" title="Mistake DNA" sub={coach.habits[0] ? coach.habits[0].name : 'Your personal habits'} onClick={() => go(coach.habits[0] ? `training/session/habit/${coach.habits[0].id}` : 'progress/dna')} />
        <Tile icon="🗺️" title="Board map drills" sub="Positions from your weakest squares, files and wings." onClick={() => go('progress/map')} />
      </div>
      <h2 className="label mb-2 mt-6">Skills</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile icon="🧩" title="Puzzles" sub="Rated, Rush, Pressure cooker, themes" value={coach.puzzles.rating} onClick={() => go('puzzles')} />
        <Tile icon="🪵" title="Woodpecker cycles" sub="One set, solved again and again, faster each time" onClick={() => go('train/woodpecker')} />
        <Tile icon="🧮" title="Calculation" sub="Visualise the line, count the exchange" value={r('calculation')} onClick={() => go('train/visualize')} />
        <Tile icon="✨" title="Imagination" sub="Brilliant hunt, candidate storm, what do they want…" value={r('imagination')} onClick={() => go('train/imagination')} />
        <Tile icon="👁️" title="Board vision" sub="Coordinates, memory, loose pieces, knight routes" value={r('vision')} onClick={() => go('train/vision')} />
        <Tile icon="🔤" title="Chess language" sub={`Level ${coach.language.level}: ${coach.language.label}`} value={coach.language.rating ?? '—'} onClick={() => go('train/language')} />
        <Tile icon="🤔" title="Thinking trainer" sub="Candidates, then their best reply" value={tr.think ?? '—'} onClick={() => go('train/think')} />
        <Tile icon="🙈" title="Blindfold ladder" sub="Puzzles with the pieces fading" onClick={() => go('train/blind')} />
        <Tile icon="♔" title="Endgames" sub="Theory positions to play out, endgame tactics" value={r('endgame')} onClick={() => go('train/endgames')} />
      </div>
      <h2 className="label mb-2 mt-6">Openings and lessons</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile icon="📖" title="Openings" sub="Recommended for you, your lines, courses" value={r('opening')} onClick={() => go('openings')} />
        <Tile icon="📘" title="Lessons" sub="32 guided lessons with board challenges" onClick={() => go('learn')} />
        <Tile icon="🏆" title="Monthly exam" sub="Benchmark every skill once a month" onClick={() => go('exam')} />
        <Tile icon="🎬" title="Weekly film" sub="Your highlights and report card" onClick={() => go('film')} />
      </div>
    </Page>
  );
}

function Endgames({ data }: { data: AppData }) {
  const [sel, setSel] = useState<string | null>(null);
  const theory = data.exercises.filter((e) => e.source === 'theory' && e.kind === 'endgame');
  const ex = theory.find((e) => e.id === sel);
  if (ex) return (
    <div className="mx-auto w-full max-w-[1280px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <button className="text-xs text-ink-400 mb-2" onClick={() => setSel(null)}>← Endgames</button>
      <h1 className="h-display text-xl sm:text-2xl mb-3">{ex.title}</h1>
      <Solver ex={ex} mode="endgame" onNext={() => setSel(null)} />
    </div>
  );
  const solved = new Set(data.attempts.filter((a) => a.success).map((a) => a.exerciseId));
  return (
    <Page title="Endgames" subtitle="Theory positions every strong player knows. Play them out against Stockfish until the goal is reached: win or hold the draw.">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {THEORY_ENDGAMES.map((t) => {
          const id = `theory-${t.id}`;
          const k = endgameKind(t.fen);
          return (
            <button key={t.id} onClick={() => setSel(id)} className="card-hi p-4 text-left hover:border-brass-600">
              <div className="flex justify-between"><span className="font-semibold">{t.title}</span><span>{solved.has(id) ? '⭐' : ''}</span></div>
              <div className="text-xs text-ink-400">{t.goal === 'win' ? 'Win it' : 'Hold the draw'} · ~{t.rating}{k ? ` · ${k.label}` : ''}</div>
              <p className="mt-2 text-xs text-ink-300 line-clamp-3">{t.idea}</p>
            </button>
          );
        })}
      </div>
      <Card className="mt-5" title="More">
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => go('training/session/endgame')}>Mixed endgame session</button>
          <button className="btn" onClick={() => go('training/session/egtactics')}>Endgame tactics &amp; studies</button>
          <button className="btn" onClick={() => go('learn/cat/Endgames')}>Endgame lessons</button>
        </div>
      </Card>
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
    <div className="mx-auto w-full max-w-[1280px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div><a href="#/train" className="text-xs text-ink-400">← Train</a><h1 className="h-display text-xl sm:text-2xl">{mode === 'finish' ? 'Finish what you started' : 'Hold the fort'}</h1><p className="text-xs text-ink-400">{ex.title} · {i + 1} of {shown.length}</p></div>
        <Segmented value={filter} onChange={(v) => { setFilter(v); setI(0); }} options={[{ value: 'all', label: 'All' }, { value: 'endgame', label: 'Endgames only' }]} />
      </div>
      <Solver key={ex.id} ex={ex} mode={mode} onNext={() => setI((i + 1) % shown.length)} />
    </div>
  );
}
