// WEEKLY FILM SESSION: the coach's highlight reel of your week (best move,
// costliest moment, most instructive position, best game), the numbers that
// changed, and a report card with a grade per skill.
import { useMemo } from 'react';
import { Page, Card, Spinner, Empty } from '../ui/common';
import { useAppData } from '../services/data';
import { useCoach } from '../services/coach';
import { MiniBoard } from '../ui/MiniBoard';
import { CoachSays } from '../ui/Coach';
import { ClassMark } from '../ui/ClassMark';
import { Explained } from '../ui/Explained';
import { SpeakButton } from '../ui/coachUi';
import { commentFor } from '../coach/voice';
import { weeklyReport } from '../analysis/weekly';
import { grade } from '../analysis/insights';
import { gameRating } from '../analysis/ratingModel';
import { go } from '../services/router';
import type { GameRecord, MoveAnalysis } from '../analysis/types';

export function FilmPage() {
  const [data] = useAppData();
  const coach = useCoach(data);
  const week = useMemo(() => (data ? data.games.filter((g) => g.analysis && Date.now() - g.date < 7 * 86400000) : []), [data]);
  if (!data || !coach) return <Page title="Weekly film" icon="film"><Spinner /></Page>;
  const rep = weeklyReport(data.games, data.attempts, data.profile);
  const all = week.flatMap((g) => g.analysis!.moves.filter((m) => m.color === g.userColor).map((m) => ({ g, m })));
  const best = all.filter((x) => x.m.cls === 'brilliant' || x.m.cls === 'great').sort((a, b) => (a.m.cls === 'brilliant' ? -1 : 0) - (b.m.cls === 'brilliant' ? -1 : 0))[0];
  const worst = all.filter((x) => x.m.cls === 'blunder' || x.m.cls === 'miss').sort((a, b) => b.m.winLoss - a.m.winLoss)[0];
  const lesson = all.filter((x) => (x.m.cls === 'mistake' || x.m.cls === 'blunder') && x.m.tags[0] && x !== worst).sort((a, b) => b.m.tags[0].confidence - a.m.tags[0].confidence)[0];
  const bestGame = week.map((g) => ({ g, r: gameRating(g.analysis!.accuracy[g.userColor], g.analysis!.moves.filter((m) => m.color === g.userColor).length, g.userElo) })).sort((a, b) => b.r - a.r)[0];
  const A = coach.skills.anchor.rating;
  const reel = [best && { title: 'Move of the week', ...best }, worst && { title: 'Costliest moment', ...worst }, lesson && { title: 'Most instructive', ...lesson }].filter(Boolean) as { title: string; g: GameRecord; m: MoveAnalysis }[];
  return (
    <Page title="Weekly film" icon="film" subtitle={`${week.length} reviewed game${week.length === 1 ? '' : 's'} in the last 7 days.`}>
      <CoachSays text={week.length ? `Let's watch the tape. ${rep.improved.length ? `Better this week: ${rep.improved.join('; ')}.` : ''} ${rep.needsWork.length ? `Needs work: ${rep.needsWork.join('; ')}.` : ''} ${bestGame ? `Your best game: vs ${bestGame.g.opponent.name}, played like a ${bestGame.r}.` : ''}` : 'No reviewed games this week yet. Play a few and come back for the highlight reel.'} />
      {reel.length ? (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {reel.map((x) => { const c = commentFor(x.m, x.g.userColor, coach.language.maxLine); return (
            <Card key={x.title} title={<span className="flex items-center gap-2"><ClassMark k={x.m.cls} size={22} />{x.title}</span>}>
              <button className="block w-full" onClick={() => go(`review/${x.g.id}/${x.m.ply}`)}><MiniBoard fen={x.m.fenAfter} orientation={x.g.userColor === 'w' ? 'white' : 'black'} theme={data.settings.boardTheme} overlay={{ [x.m.uci.slice(0, 2)]: 'rgba(247,198,49,.45)', [x.m.uci.slice(2, 4)]: 'rgba(247,198,49,.7)' }} coords={false} /></button>
              <div className="mt-2 flex items-start justify-between gap-1"><p className={`text-sm font-semibold cls-${x.m.cls}`}>{c.headline}</p><SpeakButton text={`${c.headline} ${c.body}`} /></div>
              <p className="text-xs text-ink-300"><Explained text={c.body} /></p>
              <p className="mt-1 text-xs text-ink-300">Against {x.g.opponent.name}</p>
            </Card>); })}
        </div>
      ) : week.length ? <Empty>A clean week: no big moments either way.</Empty> : null}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="The numbers">
          <div className="divide-y divide-ink-800">{rep.metrics.map((m) => <div key={m.label} className="flex justify-between py-2 text-sm"><span>{m.label}</span><span className="tabular-nums">{m.now !== null ? m.fmt(m.now) : '–'} <span className="text-ink-300">vs {m.before !== null ? m.fmt(m.before) : '–'}</span></span></div>)}</div>
          {rep.priorities.length > 0 && <><div className="label mt-3 mb-1">Next week</div><ul className="text-sm space-y-1">{rep.priorities.map((p) => <li key={p} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-400" /><span className="flex-1">{p}</span></li>)}</ul></>}
        </Card>
        <Card title="Report card">
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-center">
            {coach.skills.core.filter((s) => s.key !== 'middlegame').map((s) => <div key={s.key} className="rounded-lg bg-ink-900 p-2"><div className="text-2xl font-bold text-ink-100">{grade(s.rating, A)}</div><div className="text-xs text-ink-300">{s.label}</div><div className="text-xs text-ink-300 tabular-nums">{s.rating ?? '–'}</div></div>)}
          </div>
          <p className="mt-2 text-xs text-ink-300">Grades are relative to your own level ({A}): B = at your level, A = a strength, C/D = where the points are.</p>
        </Card>
      </div>
    </Page>
  );
}
