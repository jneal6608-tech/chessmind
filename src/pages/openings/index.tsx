// OPENINGS: what to play (from your games and style), the library of openings
// with your results in each, your repertoire, and results by opening.
import { useMemo, useState } from 'react';
import { Page, Card, Empty, Spinner, Segmented, ResultBadge } from '../../ui/common';
import { Icon } from '../../ui/Icon';
import { MiniBoard } from '../../ui/MiniBoard';
import { CoachSays } from '../../ui/Coach';
import { Explained } from '../../ui/Explained';
import { GuessMaster } from '../../ui/GuessMaster';
import { useCoach, type CoachState } from '../../services/coach';
import { useAppData, type AppData } from '../../services/data';
import { COURSE_BY_ID, type Course } from '../../data/repertoire';
import { PROFILES } from '../../data/openingInfo';
import { coursesByUse, courseFen, openingPerformance, type CourseResults } from '../../analysis/openingResults';
import { repertoire as REP } from '../../store/db';
import { formatLine, START_FEN } from '../../chess/util';
import { go } from '../../services/router';
import { CoursePage } from './Course';
import { PracticeView } from './Practice';
import { LearnView } from './Learn';
import { HoleDrill } from './Hole';
import { YourLines } from './Lines';
import { Builder, ProfileBadges, ResultBar, customToPLine } from './shared';

export function OpeningsPage({ route }: { route: string[] }) {
  const [data] = useAppData();
  if (!data) return <Page title="Openings" icon="book"><Spinner /></Page>;
  const [a, b] = route;
  if (a === 'course' && b) return <CoursePage key={b} data={data} id={b} />;
  if (a === 'practice' && b) return <PracticeView key={b} data={data} lineId={b} />;
  if (a === 'learn' && b) return <LearnView key={b} data={data} lineId={b} />;
  if (a === 'guess' && b) return <GuessMaster key={b} data={data} id={b} startPly={Number(route[2]) || 0} color={(route[3] as 'w' | 'b') ?? 'w'} />;
  if (a === 'hole' && b && route[2] !== undefined) return <HoleDrill key={route[2]} data={data} color={b as 'w' | 'b'} uci={decodeURIComponent(route[2])} />;
  if (a === 'mine') return <YourLines data={data} />;
  if (a === 'repertoire') return <Repertoire data={data} />;
  if (a === 'results') return <Results data={data} />;
  return <Library data={data} />;
}
const Tabs = ({ at }: { at: '' | 'repertoire' | 'results' }) => (
  <div className="mb-4"><Segmented value={at} onChange={(v) => go(v ? `openings/${v}` : 'openings')} options={[{ value: '', label: 'All openings' }, { value: 'repertoire', label: 'My repertoire' }, { value: 'results', label: 'Results' }]} /></div>
);

const KIND: Record<string, string> = { fix: 'Costs you points', keep: 'Works for you', fit: 'Fits your style', stretch: 'Worth a try' };
const TONE: Record<string, string> = { fix: 'text-blunder', keep: 'text-good', fit: 'text-brass-300', stretch: 'text-great' };
function Library({ data }: { data: AppData }) {
  const coach = useCoach(data);
  const list = useMemo(() => coursesByUse(data.games), [data.games]);
  const [q, setQ] = useState('');
  const [color, setColor] = useState<'all' | 'w' | 'b'>('all');
  const [char, setChar] = useState('all');
  const [theory, setTheory] = useState('all');
  const shown = list.filter(({ c }) => (color === 'all' || c.color === color) && (char === 'all' || PROFILES[c.id]?.character === char) && (theory === 'all' || PROFILES[c.id]?.theory === theory) && (!q || `${c.name} ${c.vs} ${c.style.join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <Page title="Openings" icon="book" actions={<button className="btn" onClick={() => go('openings/mine')}><Icon name="tree" size={22} />Your lines & explorer</button>}>
      <Tabs at="" />
      {coach && <ForYou c={coach} />}
      <div className="mb-3 mt-7 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-extrabold">All openings</h2>
        <input className="input !w-44" placeholder="Search" aria-label="Search openings" value={q} onChange={(e) => setQ(e.target.value)} />
        <Segmented value={color} onChange={setColor} options={[{ value: 'all', label: 'All' }, { value: 'w', label: 'White' }, { value: 'b', label: 'Black' }]} />
        <select className="input !w-auto" aria-label="Style" value={char} onChange={(e) => setChar(e.target.value)}><option value="all">Any style</option><option value="sharp">Sharp</option><option value="balanced">Balanced</option><option value="positional">Positional</option></select>
        <select className="input !w-auto" aria-label="How much to learn" value={theory} onChange={(e) => setTheory(e.target.value)}><option value="all">Any amount of theory</option><option value="light">Little theory</option><option value="medium">Some theory</option><option value="heavy">A lot of theory</option></select>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">{shown.map(({ c, r }) => <CourseCard key={c.id} c={c} r={r} data={data} />)}</div>
      {!shown.length && <Empty>No opening matches those filters.</Empty>}
    </Page>
  );
}
function CourseCard({ c, r, data }: { c: Course; r: CourseResults | null; data: AppData }) {
  const done = c.lines.filter((l) => data.cards.get(`line:${l.id}`)?.lastSuccess).length;
  return (
    <a href={`#/openings/course/${c.id}`} className="card flex flex-col overflow-hidden p-0">
      <MiniBoard fen={courseFen(c)} orientation={c.color === 'w' ? 'white' : 'black'} theme={data.settings.boardTheme} coords={false} />
      <span className="flex flex-1 flex-col p-3">
        <span className="font-extrabold leading-tight">{c.name}</span>
        <span className="mt-0.5 text-xs text-ink-300">{c.color === 'w' ? 'White' : 'Black'}, against {c.vs}</span>
        <span className="mt-auto pt-2.5">{r ? <ResultBar w={r.w} d={r.d} l={r.l} /> : <span className="block h-5 text-xs text-ink-400">No games yet</span>}<span className="mt-1.5 block text-xs text-ink-300">{done}/{c.lines.length} lines learned</span></span>
      </span>
    </a>
  );
}
function ForYou({ c }: { c: CoachState }) {
  const order = ['fix', 'fit', 'keep', 'stretch'];
  // One of each kind first, so the row is not all of one sort.
  const recs = [...c.recs].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.score - a.score);
  const picked = [...order.map((k) => recs.find((r) => r.kind === k)), ...recs].filter((r, i, l): r is NonNullable<typeof r> => !!r && l.indexOf(r) === i);
  const [all, setAll] = useState(false);
  const style = c.style.mirror?.archetype.name;
  const edge = c.style.sharpEdge;
  if (!recs.length) return <CoachSays size={56}>Play or sync a few games and I'll tell you which openings suit you. Until then the <b>Italian Game</b> as White and the <b>Caro-Kann</b> as Black are good places to start.</CoachSays>;
  return (
    <section>
      <div className="mb-3 max-w-3xl"><CoachSays size={56}><b className="text-base">Picked from your games</b><p className="mt-0.5">{style ? `You play like ${style}` : 'Your style is still forming'}{edge === null ? '.' : edge >= 40 ? ', and you do better in sharp positions.' : edge <= -40 ? ', and you do better in quiet positions.' : ', equally at home in sharp and quiet positions.'}</p></CoachSays></div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {picked.slice(0, all ? 99 : 4).map((r) => { const course = r.courseId ? COURSE_BY_ID.get(r.courseId) : undefined; return (
          <div key={r.kind + r.name + r.color} className="card flex flex-col p-4">
            <span className={`text-xs font-extrabold ${TONE[r.kind]}`}>{KIND[r.kind]}</span>
            <span className="mt-0.5 font-extrabold leading-tight">{r.name}</span><span className="text-xs text-ink-300">as {r.color === 'w' ? 'White' : 'Black'}</span>
            <p className="mt-2 flex-1 text-sm text-ink-200"><Explained text={r.why} /></p>
            {course && PROFILES[course.id] && <div className="mt-2"><ProfileBadges p={PROFILES[course.id]} /></div>}
            <button className="btn btn-sm mt-3" onClick={() => go(course ? `openings/course/${course.id}` : 'openings/mine')}>{r.kind === 'fix' ? (course ? 'Fix it' : 'See where it goes wrong') : course ? 'Open' : 'See your lines'}</button>
          </div>); })}
      </div>
      {picked.length > 4 && <button className="btn btn-ghost mt-2" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${picked.length - 4} more`}</button>}
    </section>
  );
}

function Repertoire({ data }: { data: AppData }) {
  const [builder, setBuilder] = useState(false);
  const lines = data.repertoire;
  const due = lines.filter((l) => { const c = data.cards.get(`line:${l.id}`); return !c || c.due <= Date.now(); });
  return (
    <Page title="My repertoire" icon="star" actions={<button className="btn" onClick={() => setBuilder(true)}>Add a line</button>}>
      <Tabs at="repertoire" />
      {!lines.length && <Empty>Nothing here yet. Open an opening and press "Add to my repertoire", or add a line of your own.</Empty>}
      {due.length > 0 && <Card className="mb-4"><div className="flex flex-wrap items-center gap-3"><Icon name="brain" size={34} /><span className="flex-1 font-extrabold">{due.length} line{due.length === 1 ? '' : 's'} to practise</span><button className="btn btn-primary" onClick={() => go(`openings/practice/${due[0].id}`)}>Practise</button></div></Card>}
      {lines.length > 0 && <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">{(['w', 'b'] as const).map((col) => (
        <Card key={col} title={`As ${col === 'w' ? 'White' : 'Black'}`}>
          <div className="-mx-2">{lines.filter((l) => l.color === col).map((l) => { const p = customToPLine(l), card = data.cards.get(`line:${l.id}`); return (
            <div key={l.id} className="flex items-center gap-3 rounded-lg p-2 hover:bg-ink-800">
              <Icon name={card?.lastSuccess ? 'check' : 'book'} size={28} />
              <span className="min-w-0 flex-1"><span className="block truncate font-extrabold">{l.name}</span><span className="block truncate text-xs text-ink-300">{formatLine(START_FEN, p.san)}</span><span className="block text-xs text-ink-400">{card ? (card.lastSuccess ? `Next review ${new Date(card.due).toLocaleDateString()}` : 'Needs practice') : 'Not practised yet'}</span></span>
              <button className="btn btn-sm" onClick={() => go(`openings/practice/${l.id}`)}>Practise</button><button className="btn btn-sm" onClick={() => go(`play/line/${l.id}`)}>Play</button><button className="btn btn-sm btn-ghost !px-1.5" onClick={() => { if (confirm(`Remove "${l.name}" from your repertoire?`)) void REP.del(l.id); }} aria-label={`Remove ${l.name}`}>✕</button>
            </div>); })}</div>
          {!lines.some((l) => l.color === col) && <p className="text-sm text-ink-300">No lines yet.</p>}
        </Card>))}</div>}
      <Builder open={builder} onClose={() => setBuilder(false)} />
    </Page>
  );
}

function Results({ data }: { data: AppData }) {
  const perf = useMemo(() => openingPerformance(data), [data]);
  const wrong = data.ownExercises.filter((e) => e.phase === 'opening');
  return (
    <Page title="Opening results" icon="stats">
      <Tabs at="results" />
      {!perf.length && <Empty>No games yet. Your results in each opening appear here as you play.</Empty>}
      <div className="space-y-4">
        {perf.length > 0 && (['w', 'b'] as const).map((col) => (
          <Card key={col} title={`As ${col === 'w' ? 'White' : 'Black'}`}>
            {perf.some((r) => r.color === col) ? <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-ink-300"><th className="py-1.5 pr-2">Opening</th><th className="px-2">Games</th><th className="w-44 px-2">Won, drawn, lost</th><th className="px-2 text-right">Score</th><th className="px-2 text-right">Opening accuracy</th><th className="px-2 text-right">Mistakes a game</th></tr></thead>
              <tbody>{perf.filter((r) => r.color === col).map((r) => <tr key={r.family} className="border-t border-ink-700"><td className="min-w-36 py-2 pr-2 font-bold">{r.family}</td><td className="px-2 tabular-nums">{r.games}</td><td className="px-2"><ResultBar w={r.w} d={r.d} l={r.l} /></td><td className="px-2 text-right font-bold tabular-nums">{(((r.w + r.d / 2) / r.games) * 100).toFixed(0)}%</td><td className="px-2 text-right tabular-nums">{Number.isNaN(r.acc) ? '–' : `${r.acc.toFixed(0)}%`}</td><td className="px-2 text-right tabular-nums">{Number.isNaN(r.errors) ? '–' : r.errors.toFixed(1)}</td></tr>)}</tbody>
            </table></div> : <p className="text-sm text-ink-300">No games with this colour yet.</p>}
          </Card>))}
        {wrong.length > 0 && <Card title="Opening mistakes from your games" right={<button className="btn btn-sm" onClick={() => go('training/session/mistakes')}>Practise your mistakes</button>}>
          <div className="-mx-2">{wrong.slice(0, 8).map((e) => { const g = data.games.find((x) => x.id === e.gameId); return <button key={e.id} onClick={() => go(`training/solve/${e.id}`)} className="row"><span className="min-w-0 flex-1 truncate text-sm font-bold">{e.title}</span>{g && <ResultBadge result={g.result} color={g.userColor} />}</button>; })}</div>
        </Card>}
      </div>
    </Page>
  );
}
