import { Explained } from '../ui/Explained';
// OPENINGS: idea-first courses, line practice with spaced repetition, a
// personal repertoire builder, and how you actually score in each opening.
import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../ui/Board';
import { Solver } from '../ui/Solver';
import { GuessMaster } from '../ui/GuessMaster';
import { Page, Card, Empty, Spinner, Segmented, Modal, ResultBadge } from '../ui/common';
import { useCoach, type CoachState } from '../services/coach';
import { MiniBoard } from '../ui/MiniBoard';
import type { TreeNode } from '../analysis/repertoire';
import { fetchMasters, fetchAtLevel, ratingBuckets, speedsFor, scoreFor, ExplorerError, type Explorer } from '../services/explorer';
import { useAppData, type AppData } from '../services/data';
import { COURSES, type Course } from '../data/repertoire';
import { repertoire as REP, attempts, srs, type RepertoireLine } from '../store/db';
import { nextCard } from '../training/srs';
import { tryMove, uid, formatLine } from '../chess/util';
import { lookupOpening, openingFamily } from '../openings/identify';
import { resultFor } from '../ui/common';
import { playSound } from '../services/sound';
import { go } from '../services/router';
import { teachMove, lineSummary } from '../openings/teachLine';
import { CoachSays } from '../ui/Coach';
import { WhyBetter } from '../ui/WhyBetter';
import { analyzeCandidates, compareMoves, type Comparison } from '../coach/compare';
import { coachEngine } from '../engine/browser';
import { PROFILES, LINE_ABOUT, CHARACTER_TEXT, THEORY_TEXT, APPROACH_TEXT, type OpeningProfile } from '../data/openingInfo';

interface PLine { id: string; name: string; color: 'w' | 'b'; uci: string[]; san: string[]; notes: Record<number, string>; trap?: { badPly: number; text: string }; courseId?: string; custom?: boolean }

function toPLine(c: Course, l: Course['lines'][number]): PLine {
  const ch = new Chess();
  const uci: string[] = [], san: string[] = [];
  for (const s of l.san.split(' ')) { const m = ch.move(s); uci.push(m.lan); san.push(m.san); }
  return { id: l.id, name: l.name, color: c.color, uci, san, notes: l.notes ?? {}, trap: l.trap, courseId: c.id };
}
function customToPLine(r: RepertoireLine): PLine {
  const ch = new Chess();
  const san = r.moves.map((u) => tryMove(ch, u)?.san ?? u);
  return { id: r.id, name: r.name, color: r.color, uci: r.moves, san, notes: r.notes ? { [r.moves.length - 1]: r.notes } : {}, custom: true };
}

export function recommendCourses(d: AppData): { id: string; why: string }[] {
  const keys = new Set(d.profile.stats.slice(0, 6).map((s) => s.key));
  const out: { id: string; why: string }[] = [];
  if (keys.has('opening_development') || keys.has('early_queen') || keys.has('center_control'))
    out.push({ id: 'italian', why: 'Your games show slow development or early queen moves; the Italian is built on quick, natural development and castling.' });
  if (keys.has('king_safety') || keys.has('hanging_pieces') || keys.has('missed_threat'))
    out.push({ id: 'caro', why: 'You often face threats against loose pieces or your king; the Caro-Kann gives a solid structure with fewer early tactics.' });
  if (keys.has('missed_fork') || keys.has('missed_tactic') || keys.has('missed_pin'))
    out.push({ id: 'e5-black', why: 'Open games after 1...e5 create many tactical patterns: good practice for the tactics you miss.' });
  if (keys.has('passive_play') || keys.has('piece_placement') || keys.has('opening_unfamiliar'))
    out.push({ id: 'london', why: 'A system opening with the same plan against everything: fewer lines to learn, more time to understand middlegame plans.' });
  if (!out.length) out.push({ id: 'italian', why: 'A principled first repertoire as White.' }, { id: 'caro', why: 'A solid, idea-driven reply to 1.e4.' }, { id: 'qgd', why: 'A classical, sound reply to 1.d4.' });
  return out;
}

export function OpeningsPage({ route }: { route: string[] }) {
  const [data] = useAppData();
  if (!data) return <Page title="Openings"><Spinner /></Page>;
  if (route[0] === 'course' && route[1]) return <CourseView data={data} id={route[1]} />;
  if (route[0] === 'practice' && route[1]) return <PracticeView data={data} lineId={route[1]} />;
  if (route[0] === 'learn' && route[1]) return <LearnView key={route[1]} data={data} lineId={route[1]} />;
  if (route[0] === 'guess' && route[1]) return <GuessMaster key={route[1]} data={data} id={route[1]} startPly={Number(route[2]) || 0} color={(route[3] as 'w' | 'b') ?? 'w'} />;
  if (route[0] === 'hole' && route[1] && route[2] !== undefined) return <HoleDrill key={route[2]} data={data} color={route[1] as 'w' | 'b'} uci={decodeURIComponent(route[2])} />;
  return <OpeningsHome data={data} initial={route[0] === 'mine' ? 'yours' : route[0] === 'courses' ? 'courses' : undefined} />;
}

function OpeningsHome({ data, initial }: { data: AppData; initial?: 'yours' | 'courses' }) {
  const [tab, setTab] = useState<'foryou' | 'yours' | 'courses' | 'mine' | 'stats'>(initial ?? 'foryou');
  const coach = useCoach(data);
  const [builder, setBuilder] = useState(false);
  const recs = recommendCourses(data);
  const perf = useMemo(() => openingPerformance(data), [data]);
  const [fColor, setFColor] = useState<'all' | 'w' | 'b'>('all');
  const [fChar, setFChar] = useState<string>('all');
  const [fTheory, setFTheory] = useState<string>('all');
  const shown = COURSES.filter((c) => (fColor === 'all' || c.color === fColor) && (fChar === 'all' || PROFILES[c.id]?.character === fChar) && (fTheory === 'all' || PROFILES[c.id]?.theory === fTheory));
  return (
    <Page title="Openings" subtitle="Learn a small repertoire by its ideas, practise it until it is automatic, and see how each opening actually works out in your games."
      actions={<button className="btn" onClick={() => setBuilder(true)}>+ Add a line</button>}>
      <div className="mb-4"><Segmented value={tab} onChange={setTab} options={[{ value: 'foryou', label: 'For you' }, { value: 'yours', label: 'Your lines' }, { value: 'courses', label: 'Courses' }, { value: 'mine', label: 'My repertoire' }, { value: 'stats', label: 'Performance' }]} /></div>
      {tab === 'foryou' && coach && <ForYou c={coach} />}
      {tab === 'yours' && coach && <YourLines c={coach} theme={data.settings.boardTheme} />}
      {tab === 'courses' && (
        <>
          <Card className="mb-5 card-hi" title="Quick picks">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {recs.map((r) => { const c = COURSES.find((x) => x.id === r.id)!; return (
                <a key={r.id} href={`#/openings/course/${c.id}`} className="rounded-xl border border-brass-600/50 bg-brass-500/5 p-3 hover:border-brass-400">
                  <div className="font-semibold">{c.name} <span className="text-xs text-ink-400">as {c.color === 'w' ? 'White' : 'Black'}</span></div>
                  <p className="mt-1 text-xs text-ink-300">{r.why}</p>
                </a>); })}
            </div>
          </Card>
          <div className="mb-4 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="label mr-1">Filter</span>
            {([['all', 'Both colours'], ['w', 'White'], ['b', 'Black']] as const).map(([v, l]) => <button key={v} onClick={() => setFColor(v)} className={`chip !py-1 ${fColor === v ? 'text-brass-300 border-brass-600' : ''}`}>{l}</button>)}
            <span className="mx-1 text-ink-600">|</span>
            {['all', 'sharp', 'balanced', 'positional'].map((v) => <button key={v} onClick={() => setFChar(v)} className={`chip !py-1 ${fChar === v ? 'text-brass-300 border-brass-600' : ''}`}>{v === 'all' ? 'Any style' : v}</button>)}
            <span className="mx-1 text-ink-600">|</span>
            {['all', 'light', 'medium', 'heavy'].map((v) => <button key={v} onClick={() => setFTheory(v)} className={`chip !py-1 ${fTheory === v ? 'text-brass-300 border-brass-600' : ''}`}>{v === 'all' ? 'Any theory' : `${v} theory`}</button>)}
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((c) => {
              const lines = c.lines.map((l) => l.id);
              const practised = lines.filter((id) => data.cards.get(`line:${id}`)?.lastSuccess).length;
              return (
                <a key={c.id} href={`#/openings/course/${c.id}`} className="card p-4 hover:border-ink-500 transition-colors">
                  <div className="flex items-center justify-between"><div className="font-semibold text-lg h-display">{c.name}</div><span className="chip">{c.color === 'w' ? 'White' : 'Black'} · vs {c.vs}</span></div>
                  <p className="mt-2 text-sm text-ink-300">{c.summary}</p>
                  {PROFILES[c.id] && <ProfileBadges p={PROFILES[c.id]} />}
                  <div className="mt-2 flex flex-wrap gap-1">{c.style.map((s) => <span key={s} className="chip !text-[10px]">{s}</span>)}</div>
                  <div className="mt-3 text-xs text-ink-400">{practised}/{lines.length} lines mastered</div>
                </a>
              );
            })}
          </div>
        </>
      )}
      {tab === 'mine' && <MyRepertoire data={data} onAdd={() => setBuilder(true)} />}
      {tab === 'stats' && <PerformanceTable perf={perf} data={data} />}
      <Builder open={builder} onClose={() => setBuilder(false)} />
    </Page>
  );
}

function MyRepertoire({ data, onAdd }: { data: AppData; onAdd: () => void }) {
  const lines = data.repertoire;
  if (!lines.length) return <Empty>Your personal repertoire is empty. Add lines from a course ("Add to my repertoire") or record your own with <button className="underline text-brass-300" onClick={onAdd}>+ Add a line</button>.</Empty>;
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      {(['w', 'b'] as const).map((col) => (
        <Card key={col} title={`As ${col === 'w' ? 'White' : 'Black'}`}>
          <div className="space-y-2">
            {lines.filter((l) => l.color === col).map((l) => { const p = customToPLine(l); const card = data.cards.get(`line:${l.id}`); return (
              <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg bg-ink-900 px-3 py-2">
                <div className="min-w-0"><div className="text-sm font-semibold truncate">{l.name}</div><div className="text-xs text-ink-400 font-mono truncate">{formatLine(new Chess().fen(), p.san)}</div>
                  <div className="text-[11px] text-ink-500">{card ? (card.lastSuccess ? `next review ${new Date(card.due).toLocaleDateString()}` : 'needs practice') : 'not practised yet'}</div></div>
                <div className="flex gap-1 shrink-0"><button className="btn btn-sm btn-primary" onClick={() => go(`openings/practice/${l.id}`)}>Practise</button><button className="btn btn-sm" onClick={() => go(`play/line/${l.id}`)}>Play</button><button className="btn btn-sm" onClick={() => REP.del(l.id)} aria-label="Remove">✕</button></div>
              </div>); })}
            {!lines.some((l) => l.color === col) && <p className="text-sm text-ink-400">No lines yet.</p>}
          </div>
        </Card>
      ))}
    </div>
  );
}

function CourseView({ data, id }: { data: AppData; id: string }) {
  const c = COURSES.find((x) => x.id === id);
  const [lineIdx, setLineIdx] = useState(0);
  const [ply, setPly] = useState(-1);
  if (!c) return <Page title="Course"><Empty>Not found.</Empty></Page>;
  const lines = c.lines.map((l) => toPLine(c, l));
  const line = lines[lineIdx];
  const ch = new Chess();
  for (const u of line.uci.slice(0, ply + 1)) tryMove(ch, u);
  const note = ply >= 0 ? line.notes[ply] : undefined;
  const lastU = ply >= 0 ? line.uci[ply] : undefined;
  const inRep = data.repertoire.some((r) => r.moves.join(' ') === line.uci.join(' '));
  const nameHere = lookupOpening(ch.fen())?.name;
  return (
    <div className="mx-auto w-full max-w-[1280px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <div className="mb-3 px-2 sm:px-0"><a href="#/openings" className="text-xs text-ink-400 hover:text-ink-200">← Openings</a><h1 className="h-display text-2xl">{c.name} <span className="text-base text-ink-400">as {c.color === 'w' ? 'White' : 'Black'}</span></h1></div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px] items-start">
        <div className="mx-auto w-full max-w-[min(100%,calc(100vh-180px))]">
          <Board fen={ch.fen()} orientation={c.color === 'w' ? 'white' : 'black'} movable="none" lastMove={lastU ? [lastU.slice(0, 2), lastU.slice(2, 4)] : undefined}
            highlights={line.trap && ply === line.trap.badPly && lastU ? { [lastU.slice(2, 4)]: 'hl-info' } : undefined} theme={data.settings.boardTheme} />
          <div className="mt-2 flex justify-center gap-2">
            <button className="btn btn-sm" onClick={() => setPly(-1)}>⏮</button><button className="btn btn-sm" onClick={() => setPly(Math.max(-1, ply - 1))}>◀</button>
            <button className="btn btn-sm" onClick={() => setPly(Math.min(line.uci.length - 1, ply + 1))}>▶</button><button className="btn btn-sm" onClick={() => setPly(line.uci.length - 1)}>⏭</button>
          </div>
        </div>
        <div className="space-y-3">
          {PROFILES[c.id] && <AboutCard p={PROFILES[c.id]} />}
          <Card title="Key ideas"><ul className="list-disc pl-5 space-y-1 text-sm text-ink-200">{c.ideas.map((x) => <li key={x}><Explained text={x} /></li>)}</ul>
            <div className="label mt-3 mb-1">Typical plans</div><ul className="list-disc pl-5 space-y-1 text-sm text-ink-300">{c.plans.map((x) => <li key={x}><Explained text={x} /></li>)}</ul></Card>
          <Card title="Lines">
            <div className="space-y-1">
              {lines.map((l, i) => (
                <button key={l.id} onClick={() => { setLineIdx(i); setPly(-1); }} className={`w-full rounded-lg px-3 py-2 text-left ${i === lineIdx ? 'bg-brass-500/15 ring-1 ring-brass-600' : 'hover:bg-ink-800'}`}>
                  <div className="flex items-center justify-between"><span className="text-sm font-semibold">{l.name}</span>{l.trap && <span className="chip !text-[10px] text-miss">trap</span>}</div>
                  <div className="text-[11px] text-ink-400">{data.cards.get(`line:${l.id}`)?.lastSuccess ? 'mastered for now ✓' : 'not mastered'}</div>
                </button>
              ))}
            </div>
          </Card>
          <Card>
            <div className="text-xs font-mono text-ink-300 leading-relaxed">
              {line.san.map((s, i) => <button key={i} onClick={() => setPly(i)} className={`mr-1 rounded px-0.5 ${i === ply ? 'bg-brass-500/30 text-brass-300' : 'hover:text-ink-100'} ${line.trap?.badPly === i ? 'underline decoration-miss' : ''}`}>{i % 2 === 0 ? `${i / 2 + 1}.` : ''}{s}</button>)}
            </div>
            {LINE_ABOUT[line.id] && <p className="mt-2 text-sm text-ink-300"><b className="text-ink-100">{line.name}:</b> <Explained text={LINE_ABOUT[line.id]} /></p>}
            {nameHere && ply >= 0 && <p className="mt-1 text-xs text-brass-300">Position: {nameHere}</p>}
            <div className="mt-3 min-h-[3rem] text-sm text-ink-200">{ply < 0 ? 'Step through the line with ▶: every move is explained. Or use "Learn this line" to find the moves yourself from their ideas.' : (() => {
              const before = new Chess(); for (const u of line.uci.slice(0, ply)) tryMove(before, u);
              const t = teachMove(before.fen(), line.uci[ply], c.color, note);
              return <><span className="label !text-[10px] block">{t.mine ? 'Why this move' : 'Their idea'} · {Math.floor(ply / 2) + 1}{ply % 2 === 0 ? '.' : '...'}{t.san}</span><Explained text={t.text} /></>;
            })()}</div>
            {ply === line.uci.length - 1 && (
              <div className="mt-3 rounded-lg bg-ink-900 p-3 text-sm">
                <div className="label !text-[10px]">Where this line leaves you</div>
                <ul className="mt-1 list-disc pl-5 space-y-0.5 text-ink-300">{lineSummary(ch.fen(), c.color).map((x) => <li key={x}>{x}</li>)}</ul>
                <div className="label !text-[10px] mt-2">Your plans from here</div>
                <ul className="mt-1 list-disc pl-5 space-y-0.5 text-ink-200">{c.plans.map((x) => <li key={x}><Explained text={x} /></li>)}</ul>
              </div>
            )}
            {line.trap && ply >= line.trap.badPly && <p className="mt-2 text-sm text-miss"><Explained text={line.trap.text} /></p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn btn-primary btn-sm" onClick={() => go(`openings/learn/${line.id}`)}>Learn this line</button>
              <button className="btn btn-sm" onClick={() => go(`openings/practice/${line.id}`)}>Practise from memory</button>
              <button className="btn btn-sm" onClick={() => go(`play/line/${line.id}`)}>Play it vs the bot</button>
              <button className="btn btn-sm" disabled={inRep} onClick={() => REP.put({ id: uid(), color: c.color, name: `${c.name}: ${line.name}`, moves: line.uci, source: 'builtin', courseId: c.id, created: Date.now() })}>{inRep ? 'In my repertoire ✓' : 'Add to my repertoire'}</button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function findLine(data: AppData, id: string): PLine | undefined {
  for (const c of COURSES) { const l = c.lines.find((x) => x.id === id); if (l) return toPLine(c, l); }
  const r = data.repertoire.find((x) => x.id === id);
  return r ? customToPLine(r) : undefined;
}

function PracticeView({ data, lineId }: { data: AppData; lineId: string }) {
  const line = findLine(data, lineId);
  const [ply, setPly] = useState(0); // moves played so far
  const [errors, setErrors] = useState(0);
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState(false);
  const [t0] = useState(Date.now());
  const [wrongSq, setWrongSq] = useState<string | null>(null);
  const userIdx = (i: number) => (line!.color === 'w' ? i % 2 === 0 : i % 2 === 1);
  // The app plays the other side automatically, and records the result at the end.
  useEffect(() => {
    if (!line || done) return;
    if (ply >= line.uci.length) {
      setDone(true);
      const success = errors === 0;
      void attempts.add({ id: uid(), exerciseId: `line:${line.id}`, date: Date.now(), success, timeMs: Date.now() - t0, theme: 'opening', kind: 'opening', rating: 1000 + line.uci.length * 25, hints: 0, mode: 'opening' });
      void srs.get(`line:${line.id}`).then((c) => srs.put(nextCard(c, `line:${line.id}`, success, Date.now() - t0)));
      playSound(success ? 'good' : 'move');
      return;
    }
    if (!userIdx(ply)) { const t = setTimeout(() => setPly(ply + 1), 450); return () => clearTimeout(t); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply, done, line?.id]);
  if (!line) return <Page title="Practice"><Empty>Line not found.</Empty></Page>;
  const ch = new Chess();
  for (const u of line.uci.slice(0, ply)) tryMove(ch, u);
  function onMove(uci: string) {
    if (done || !userIdx(ply)) return;
    const expected = line!.uci[ply];
    if (uci === expected) { setPly(ply + 1); setMsg(`Correct. ${teachMove(ch.fen(), expected, line!.color, line!.notes[ply]).text}`); setWrongSq(null); playSound('move'); }
    else {
      setErrors((e) => e + 1);
      const san = new Chess(ch.fen()).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as 'q' | undefined })?.san;
      const t = teachMove(ch.fen(), expected, line!.color, line!.notes[ply]);
      setMsg(`${san} is not the repertoire move. The idea of the book move: ${t.clue}`);
      setWrongSq(expected.slice(0, 2));
      playSound('bad');
    }
  }
  const lastU = ply > 0 ? line.uci[ply - 1] : undefined;
  return (
    <div className="mx-auto w-full max-w-[1280px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <div className="mb-3 px-2 sm:px-0"><button onClick={() => history.back()} className="text-xs text-ink-400 hover:text-ink-200">← Back</button><h1 className="h-display text-2xl">Practise: {line.name}</h1></div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
        <div className="mx-auto w-full max-w-[min(100%,calc(100vh-180px))]">
          <Board fen={ch.fen()} orientation={line.color === 'w' ? 'white' : 'black'} movable={!done && userIdx(ply) ? (line.color === 'w' ? 'white' : 'black') : 'none'} onMove={onMove}
            lastMove={lastU ? [lastU.slice(0, 2), lastU.slice(2, 4)] : undefined} highlights={wrongSq && errors > 1 ? { [wrongSq]: 'hl-info' } : undefined} theme={data.settings.boardTheme} />
        </div>
        <Card>
          <div className="text-sm text-ink-300">Play the {line.color === 'w' ? 'White' : 'Black'} moves of this line from memory. The other side moves automatically.</div>
          <div className="mt-3 text-xs font-mono text-ink-400">{formatLine(new Chess().fen(), line.san.slice(0, ply)) || '—'}</div>
          {msg && <p className="mt-3 text-sm text-ink-200"><Explained text={msg} /></p>}
          {line.trap && ply > line.trap.badPly && <p className="mt-3 text-sm text-miss">{line.trap.text}</p>}
          {done && <div className="mt-4">
            <div className={`font-semibold ${errors ? 'text-mistake' : 'text-good'}`}>{errors ? `Completed with ${errors} error${errors === 1 ? '' : 's'}: it comes back for review tomorrow.` : 'Perfect! This line comes back at a longer interval.'}</div>
            <div className="mt-3 flex gap-2"><button className="btn" onClick={() => { setPly(0); setErrors(0); setDone(false); setMsg(''); }}>Again</button><button className="btn btn-primary" onClick={() => history.back()}>Done</button></div>
          </div>}
        </Card>
      </div>
    </div>
  );
}

function Builder({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [moves, setMoves] = useState<string[]>([]);
  const [color, setColor] = useState<'w' | 'b'>('w');
  const [name, setName] = useState('');
  const ch = new Chess();
  for (const u of moves) tryMove(ch, u);
  const auto = lookupOpening(ch.fen())?.name;
  return (
    <Modal open={open} onClose={onClose} title="Add a repertoire line">
      <p className="text-xs text-ink-400 mb-2">Play the moves for both sides on the board.</p>
      <div className="max-w-[340px] mx-auto"><Board fen={ch.fen()} orientation={color === 'w' ? 'white' : 'black'} movable="both" onMove={(u) => setMoves([...moves, u])} lastMove={moves.length ? [moves[moves.length - 1].slice(0, 2), moves[moves.length - 1].slice(2, 4)] : undefined} /></div>
      <div className="mt-2 text-xs font-mono text-ink-300 min-h-4">{formatLine(new Chess().fen(), ch.history())}</div>
      <div className="mt-3 flex items-center gap-2"><Segmented value={color} onChange={setColor} options={[{ value: 'w', label: 'I play White' }, { value: 'b', label: 'I play Black' }]} />
        <button className="btn btn-sm" onClick={() => setMoves(moves.slice(0, -1))} disabled={!moves.length}>Undo</button></div>
      <input className="input mt-3" placeholder={auto ?? 'Name (e.g. "My Sicilian sideline")'} value={name} onChange={(e) => setName(e.target.value)} />
      <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={moves.length < 2} onClick={async () => { await REP.put({ id: uid(), color, name: name || auto || 'My line', moves, source: 'custom', created: Date.now() }); setMoves([]); setName(''); onClose(); }}>Save line</button></div>
    </Modal>
  );
}

interface PerfRow { family: string; color: 'w' | 'b'; games: number; w: number; d: number; l: number; acc: number; errors: number; ids: string[] }
export function openingPerformance(d: AppData): PerfRow[] {
  const map = new Map<string, PerfRow>();
  for (const g of d.games) {
    const fam = g.opening ? openingFamily(g.opening.name) : 'Unidentified';
    const k = `${fam}|${g.userColor}`;
    const row = map.get(k) ?? { family: fam, color: g.userColor, games: 0, w: 0, d: 0, l: 0, acc: 0, errors: 0, ids: [] };
    row.games++; row.ids.push(g.id);
    const r = resultFor(g.result, g.userColor);
    if (r === 'win') row.w++; else if (r === 'loss') row.l++; else if (r === 'draw') row.d++;
    if (g.analysis) { row.acc += g.analysis.phases.opening.accuracy; row.errors += g.analysis.phases.opening.mistakes + g.analysis.phases.opening.blunders; }
    map.set(k, row);
  }
  return [...map.values()].map((r) => {
    const analysed = d.games.filter((g) => r.ids.includes(g.id) && g.analysis && g.analysis.phases.opening.moves).length;
    return { ...r, acc: analysed ? r.acc / analysed : NaN, errors: analysed ? r.errors / analysed : NaN };
  }).sort((a, b) => b.games - a.games);
}

function PerformanceTable({ perf, data }: { perf: PerfRow[]; data: AppData }) {
  if (!perf.length) return <Empty>No games yet. Your results per opening appear here as you play.</Empty>;
  const openingMistakes = data.ownExercises.filter((e) => e.phase === 'opening');
  return (
    <div className="space-y-5">
      {(['w', 'b'] as const).map((col) => (
        <Card key={col} title={`As ${col === 'w' ? 'White' : 'Black'}`}>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left label"><th className="py-2 pr-2">Opening</th><th className="px-2">Games</th><th className="px-2">W / D / L</th><th className="px-2">Score</th><th className="px-2">Opening accuracy</th><th className="px-2">Errors / game</th></tr></thead>
            <tbody>{perf.filter((r) => r.color === col).map((r) => (
              <tr key={r.family} className="border-t border-ink-700">
                <td className="py-2 pr-2 font-medium">{r.family}</td><td className="px-2 tabular-nums">{r.games}</td>
                <td className="px-2 tabular-nums"><span className="text-good">{r.w}</span> / {r.d} / <span className="text-blunder">{r.l}</span></td>
                <td className="px-2 tabular-nums">{(((r.w + r.d / 2) / r.games) * 100).toFixed(0)}%</td>
                <td className="px-2 tabular-nums">{Number.isNaN(r.acc) ? '—' : `${r.acc.toFixed(0)}%`}</td>
                <td className="px-2 tabular-nums">{Number.isNaN(r.errors) ? '—' : r.errors.toFixed(1)}</td>
              </tr>))}</tbody>
          </table></div>
          {!perf.some((r) => r.color === col) && <p className="text-sm text-ink-400">No games with this colour yet.</p>}
        </Card>
      ))}
      <Card title="Opening mistakes from your games" right={openingMistakes.length ? <button className="btn btn-sm" onClick={() => go('training/session/mistakes')}>Practise</button> : null}>
        {openingMistakes.length ? <div className="space-y-1">{openingMistakes.slice(0, 8).map((e) => { const g = data.games.find((x) => x.id === e.gameId); return (
          <button key={e.id} onClick={() => go(`training/solve/${e.id}`)} className="w-full flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-ink-800 text-left text-sm">
            <span>{e.title}</span>{g && <ResultBadge result={g.result} color={g.userColor} />}
          </button>); })}</div> : <p className="text-sm text-ink-400">No serious opening mistakes found yet.</p>}
      </Card>
    </div>
  );
}

const CHAR_TONE: Record<string, string> = { sharp: 'text-blunder border-blunder/50', balanced: 'text-brass-300 border-brass-600', positional: 'text-good border-good/50' };
function ProfileBadges({ p }: { p: OpeningProfile }) {
  return (
    <div className="mt-3 flex flex-wrap gap-1">
      <span className={`chip !text-[10px] ${CHAR_TONE[p.character]}`} title={CHARACTER_TEXT[p.character]}>{p.character}</span>
      <span className="chip !text-[10px]" title={THEORY_TEXT[p.theory]}>{p.theory} theory</span>
      <span className="chip !text-[10px]" title={APPROACH_TEXT[p.approach]}>{p.approach}</span>
    </div>
  );
}
function AboutCard({ p }: { p: OpeningProfile }) {
  return (
    <Card title="What kind of opening is this?">
      <ProfileBadges p={p} />
      <ul className="mt-2 space-y-1 text-sm text-ink-300">
        <li>{CHARACTER_TEXT[p.character]}</li>
        <li>{THEORY_TEXT[p.theory]}</li>
        <li>{APPROACH_TEXT[p.approach]}</li>
      </ul>
      <div className="mt-3 text-sm"><span className="label">Typical middlegame</span><p className="text-ink-200"><Explained text={p.structure} /></p></div>
      <div className="mt-2 text-sm"><span className="label">Who it suits</span><p className="text-ink-200">{p.suits}</p></div>
      <div className="mt-2 text-sm"><span className="label">Know this first</span><p className="text-ink-200"><Explained text={p.knowFirst} /></p></div>
    </Card>
  );
}

/**
 * Guided learning of one line: their moves are played and explained; before
 * each of YOUR moves the coach gives the idea, you find the move. A different
 * move gets an engine comparison: why the book move is better.
 */
function LearnView({ data, lineId }: { data: AppData; lineId: string }) {
  const line = findLine(data, lineId);
  const course = line?.courseId ? COURSES.find((x) => x.id === line.courseId) : undefined;
  const [ply, setPly] = useState(0); // moves already on the board
  const [phase, setPhase] = useState<'ask' | 'explain' | 'wrong'>('explain');
  const [tried, setTried] = useState<string | null>(null);
  const [cmp, setCmp] = useState<Comparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const mine = (i: number) => (line!.color === 'w' ? i % 2 === 0 : i % 2 === 1);
  useEffect(() => {
    if (!line || ply >= line.uci.length) return;
    // Their move: play it and explain. Your move: ask with the idea as a clue.
    if (!mine(ply)) { const t = setTimeout(() => { setPly(ply + 1); setPhase('explain'); playSound('move'); }, 600); return () => clearTimeout(t); }
    setPhase('ask'); setTried(null); setCmp(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply, line?.id]);
  if (!line) return <Page title="Learn"><Empty>Line not found.</Empty></Page>;
  const done = ply >= line.uci.length && phase !== 'ask';
  const boardMoves = line.uci.slice(0, ply);
  const ch = new Chess(); for (const u of boardMoves) tryMove(ch, u);
  const fenNow = ch.fen();
  const before = (i: number) => { const c = new Chess(); for (const u of line.uci.slice(0, i)) tryMove(c, u); return c.fen(); };
  const lastT = ply > 0 ? teachMove(before(ply - 1), line.uci[ply - 1], line.color, line.notes[ply - 1]) : null;
  const askT = ply < line.uci.length && mine(ply) ? teachMove(fenNow, line.uci[ply], line.color, line.notes[ply]) : null;
  const lastU = ply > 0 ? line.uci[ply - 1] : undefined;

  async function onMove(uci: string) {
    if (phase !== 'ask' && phase !== 'wrong') return;
    const expected = line!.uci[ply];
    if (uci === expected) { setPly(ply + 1); setPhase('explain'); setCmp(null); playSound('good'); return; }
    const t = new Chess(fenNow); const m = tryMove(t, uci); if (!m) return;
    setTried(m.san); setPhase('wrong'); setMistakes((n) => n + 1); playSound('bad');
    setBusy(true); setCmp(null);
    try {
      const cands = await analyzeCandidates(coachEngine, fenNow, [expected, uci], 14);
      const b = cands.find((x) => x.uci === expected), y = cands.find((x) => x.uci === uci);
      if (b && y) setCmp(compareMoves(fenNow, b, y));
    } catch { /* engine busy */ } finally { setBusy(false); }
  }
  return (
    <div className="mx-auto w-full max-w-[1280px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <div className="mb-3 px-2 sm:px-0"><button onClick={() => history.back()} className="text-xs text-ink-400 hover:text-ink-200">← Back</button><h1 className="h-display text-2xl">Learn: {line.name}</h1>
        <p className="text-sm text-ink-300">Their moves are played and explained. Before each of your moves you get the idea; find the move that does it.</p></div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px] items-start">
        <div className="mx-auto w-full max-w-[min(100%,calc(100vh-180px))]">
          <Board fen={fenNow} orientation={line.color === 'w' ? 'white' : 'black'} movable={!done && (phase === 'ask' || phase === 'wrong') ? (line.color === 'w' ? 'white' : 'black') : 'none'} onMove={onMove}
            lastMove={lastU ? [lastU.slice(0, 2), lastU.slice(2, 4)] : undefined} theme={data.settings.boardTheme} />
          <p className="mt-2 text-center font-mono text-xs text-ink-400">{formatLine(new Chess().fen(), line.san.slice(0, ply)) || 'Start position'}</p>
        </div>
        <div className="space-y-3">
          <Card>
            <div className="mb-3 flex gap-0.5">{line.uci.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < ply ? 'bg-brass-500' : 'bg-ink-700'} ${mine(i) ? '' : 'opacity-60'}`} />)}</div>
            {lastT && phase !== 'wrong' && (
              <div className="mb-3 rounded-lg bg-ink-900 p-3 text-sm">
                <span className="label !text-[10px] block">{lastT.mine ? 'Your move' : 'Their move'} · {Math.floor((ply - 1) / 2) + 1}{(ply - 1) % 2 === 0 ? '.' : '...'}{lastT.san}</span>
                <Explained text={lastT.text} />
              </div>
            )}
            {!done && phase === 'ask' && askT && (
              <CoachSays mood="thinking" size={56}>
                <span className="font-semibold text-brass-300">Your move.</span> The idea: <Explained text={askT.clue} />
              </CoachSays>
            )}
            {phase === 'wrong' && askT && (
              <CoachSays mood="concerned" size={56}>
                <b>{tried}</b> isn't the book move. {busy ? 'Let me compare it with the book move…' : ''} The idea was: <Explained text={askT.clue} />
              </CoachSays>
            )}
            {phase === 'wrong' && cmp && <WhyBetter c={cmp} className="mt-2" title={`Why the book move ${cmp.better.uci === line.uci[ply] ? cmp.better.san : cmp.worse.san} is the choice`} />}
            {phase === 'wrong' && <div className="mt-3 flex gap-2"><button className="btn btn-sm" onClick={() => { setPhase('ask'); setCmp(null); }}>Try again</button>
              <button className="btn btn-sm" onClick={() => { setPly(ply + 1); setPhase('explain'); setCmp(null); }}>Show me</button></div>}
            {done && (
              <div className="space-y-3">
                <CoachSays mood={mistakes ? 'happy' : 'cool'} size={56} text={mistakes ? `Line done with ${mistakes} slip${mistakes > 1 ? 's' : ''}. Learn it again tomorrow, then practise it from memory.` : 'Line done without a slip. Now practise it from memory, then play it against the bot.'} />
                <div className="rounded-lg bg-ink-900 p-3 text-sm">
                  <div className="label !text-[10px]">Where this line leaves you</div>
                  <ul className="mt-1 list-disc pl-5 space-y-0.5 text-ink-300">{lineSummary(fenNow, line.color).map((x) => <li key={x}>{x}</li>)}</ul>
                  {course && <><div className="label !text-[10px] mt-2">Your plans from here</div><ul className="mt-1 list-disc pl-5 space-y-0.5 text-ink-200">{course.plans.map((x) => <li key={x}><Explained text={x} /></li>)}</ul></>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-primary btn-sm" onClick={() => go(`play/line/${line.id}`)}>Play it vs the bot</button>
                  <button className="btn btn-sm" onClick={() => go(`openings/practice/${line.id}`)}>Practise from memory</button>
                  <button className="btn btn-sm" onClick={() => go(`analysis/${encodeURIComponent(fenNow)}`)}>Analyse the final position</button>
                  <button className="btn btn-sm" onClick={() => { setPly(0); setMistakes(0); setPhase('explain'); }}>Again</button>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- For you
const REC_TITLE: Record<string, [string, string]> = {
  fix: ['Fix or replace', 'Openings you play that cost you points, with what to do about them.'],
  keep: ['Keep playing', 'Your best openings: they work for you.'],
  fit: ['Fits your style', 'New openings that match how you already play.'],
  stretch: ['Stretch picks', 'Outside your usual style, but your strengths say you would handle them well.'],
};
function ForYou({ c }: { c: CoachState }) {
  const groups = (['fix', 'keep', 'fit', 'stretch'] as const).map((k) => ({ k, list: c.recs.filter((r) => r.kind === k) })).filter((g) => g.list.length);
  if (!groups.length) return <Empty>Recommendations appear once a few of your games are analysed.</Empty>;
  return (
    <div className="space-y-5 mb-6">
      <p className="text-sm text-ink-300">Your style: <b className="text-ink-100">{c.style.mirror?.archetype.name ?? 'still forming'}</b>{c.style.sharpEdge !== null ? ` · ${c.style.sharpEdge >= 40 ? 'stronger in sharp positions' : c.style.sharpEdge <= -40 ? 'stronger in quiet positions' : 'balanced between sharp and quiet'}` : ''}.</p>
      {groups.map((g) => (
        <section key={g.k}>
          <h2 className="h-display text-lg">{REC_TITLE[g.k][0]}</h2>
          <p className="text-xs text-ink-400 mb-2">{REC_TITLE[g.k][1]}</p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {g.list.map((r) => {
              const course = COURSES.find((x) => x.id === r.courseId);
              return (
                <div key={r.kind + r.name + r.color} className={`rounded-xl border p-3.5 ${g.k === 'fix' ? 'border-blunder/40 bg-blunder/5' : g.k === 'keep' ? 'border-good/40 bg-good/5' : g.k === 'stretch' ? 'border-great/40 bg-great/5' : 'border-brass-600/50 bg-brass-500/5'}`}>
                  <div className="flex items-baseline justify-between gap-2"><span className="font-semibold">{r.name}</span><span className="chip">{r.color === 'w' ? 'White' : 'Black'}{r.rating ? ` · ${r.rating}` : ''}</span></div>
                  <p className="mt-1 text-xs text-ink-300 leading-relaxed"><Explained text={r.why} /></p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {course && <a className="btn btn-sm btn-primary" href={`#/openings/course/${course.id}`}>Open course</a>}
                    {course && <a className="btn btn-sm" href={`#/play/line/${course.lines[0].id}`}>Play it vs a bot</a>}
                    {g.k === 'fix' && <button className="btn btn-sm" onClick={() => go('openings/mine')}>See where it goes wrong</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Your lines (tree from your games)
function YourLines({ c, theme, pool }: { c: CoachState; theme: string; pool?: string }) {
  const [color, setColor] = useState<'w' | 'b'>('w');
  const [path, setPath] = useState<string[]>([]);
  const root = c.trees[color];
  // Follow the path through your games' tree; past it (via the explorer) there is no node.
  let node: TreeNode | null = root;
  for (const s of path) node = node?.children.find((x) => x.path[x.path.length - 1] === s) ?? null;
  const { fen, uci } = useMemo(() => { const ch = new Chess(); const u: string[] = []; for (const s of path) { try { u.push(ch.move(s).lan); } catch { break; } } return { fen: ch.fen(), uci: u }; }, [path.join(' ')]);
  const holes = c.holes.filter((h) => h.color === color);
  const lines = c.skills.lines.filter((l) => l.color === color);
  const A = c.skills.anchor.rating;
  const myTurn = (path.length % 2 === 0) === (color === 'w');
  const name = node?.name ?? lookupOpening(fen)?.name;
  return (
    <div className="mb-6 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented value={color} onChange={(v) => { setColor(v); setPath([]); }} options={[{ value: 'w', label: 'As White' }, { value: 'b', label: 'As Black' }]} />
          <div className="flex flex-wrap items-center gap-1 text-sm font-mono">
            <button className="chip" onClick={() => setPath([])}>start</button>
            {path.map((s, i) => <button key={i} className="chip" onClick={() => setPath(path.slice(0, i + 1))}>{i % 2 === 0 ? `${i / 2 + 1}.` : ''}{s}</button>)}
            {path.length > 0 && <button className="chip" onClick={() => setPath(path.slice(0, -1))} aria-label="Back one move">↶</button>}
          </div>
        </div>
        <Card title={name ?? (path.length ? path.join(' ') : 'Starting position')} right={<span className="text-xs text-ink-400">{node ? `${node.games} of your games · ${Math.round(node.score * 100)}%` : 'not in your games yet'}</span>}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[220px_1fr]">
            <div className="mx-auto w-full max-w-[240px]"><MiniBoard fen={fen} orientation={color === 'w' ? 'white' : 'black'} theme={theme} coords={false} /></div>
            <div>
              <div className="label mb-1">{myTurn ? 'Your moves here' : 'What your opponents play against you'}</div>
              <div className="divide-y divide-ink-800">
                {(node?.children ?? []).map((ch) => {
                  const san = ch.path[ch.path.length - 1];
                  const ym = node!.yourMoves[san];
                  const loss = ym ? ym.loss / ym.n : 0;
                  return (
                    <button key={san} onClick={() => setPath(ch.path)} className="w-full flex items-center justify-between gap-2 py-1.5 text-left hover:bg-ink-800/60 rounded px-1">
                      <span className="font-mono font-semibold">{san}</span>
                      <span className="flex-1 mx-2 h-1.5 rounded-full bg-ink-700 overflow-hidden"><span className="block h-full bg-brass-400" style={{ width: `${(ch.games / Math.max(1, node!.games)) * 100}%` }} /></span>
                      <span className="text-xs tabular-nums text-ink-300 w-28 text-right">{ch.games}× · {Math.round(ch.score * 100)}%{myTurn && ym && loss >= 5 ? <span className="text-blunder"> · −{loss.toFixed(0)}%</span> : ''}</span>
                    </button>
                  );
                })}
                {!node?.children.length && <p className="text-xs text-ink-500 py-2">{node ? "End of your games' opening phase here." : 'Explore on: the statistics below show how masters and players at your level continue.'}</p>}
              </div>
              {path.length > 0 && <a className="btn btn-sm mt-3" href={`#/play/moves/${encodeURIComponent(uci.join(','))}/${encodeURIComponent(path.slice(-3).join(' '))}/${color}`}>Play from here vs a bot</a>}
            </div>
          </div>
        </Card>
        <ExplorerPanel fen={fen} color={color} anchor={A} pool={pool ?? c.skills.anchor.pool} faced={node ? node.children.map((x) => x.path[x.path.length - 1]) : []} yourMove={myTurn && node ? Object.entries(node.yourMoves).sort((a, b) => b[1].n - a[1].n)[0]?.[0] : undefined}
          onMove={(san) => setPath([...path, san])} uciPath={uci} sanPath={path} />
      </div>
      <div className="space-y-4">
        <Card title="Holes to fix">
          {holes.length ? <ul className="space-y-2">{holes.slice(0, 8).map((h) => (
            <li key={h.kind + h.path.join()} className="text-sm"><Explained text={h.text} /> <button className="text-brass-300 text-xs ml-1" onClick={() => go(`openings/hole/${h.color}/${encodeURIComponent(h.uciPath.join(','))}`)}>drill →</button></li>
          ))}</ul> : <p className="text-sm text-ink-400">No holes found as {color === 'w' ? 'White' : 'Black'}.</p>}
        </Card>
        <Card title="Your lines, rated">
          {lines.length ? <div className="divide-y divide-ink-800">{lines.slice(0, 15).map((l) => (
            <div key={l.key} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span className="truncate">{l.label}</span><span className="flex items-center gap-2 shrink-0"><span className="text-[11px] text-ink-500">{l.samples}g · {Math.round((l.score ?? 0) * 100)}%</span><span className={`tabular-nums font-semibold ${l.rating! >= A + 40 ? 'text-good' : l.rating! <= A - 40 ? 'text-blunder' : ''}`}>{l.rating}</span></span></div>
          ))}</div> : <p className="text-sm text-ink-400">No games as {color === 'w' ? 'White' : 'Black'} yet.</p>}
        </Card>
      </div>
    </div>
  );
}

/** What masters and players at your level play here, with master games to replay. */
function ExplorerPanel({ fen, color, anchor, pool, faced, yourMove, onMove, uciPath, sanPath }: { fen: string; color: 'w' | 'b'; anchor: number; pool?: string; faced: string[]; yourMove?: string; onMove: (san: string) => void; uciPath: string[]; sanPath: string[] }) {
  const [tab, setTab] = useState<'level' | 'masters'>('level');
  const [res, setRes] = useState<Explorer | null>(null);
  const [err, setErr] = useState<ExplorerError | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let off = false;
    setBusy(true); setErr(null);
    (tab === 'masters' ? fetchMasters(fen) : fetchAtLevel(fen, anchor, pool))
      .then((r) => { if (!off) setRes(r); })
      .catch((e) => { if (!off) { setRes(null); setErr(e instanceof ExplorerError ? e : new ExplorerError(String(e), 'other')); } })
      .finally(() => { if (!off) setBusy(false); });
    return () => { off = true; };
  }, [fen, tab, anchor, pool]);
  const side = fen.split(' ')[1] as 'w' | 'b';
  const myTurn = side === color;
  const buckets = ratingBuckets(anchor);
  const levelLabel = `${buckets[0]}–${(buckets[1] ?? buckets[0]) + 199} ${speedsFor(pool).join('/')}`;
  const shown = (res?.moves ?? []).filter((m) => m.total > 0);
  const top = shown[0];
  return (
    <Card title="Opening explorer" right={<Segmented value={tab} onChange={setTab} options={[{ value: 'level', label: 'Your level' }, { value: 'masters', label: 'Masters' }]} />}>
      <p className="text-xs text-ink-400 mb-2">{tab === 'level' ? `Lichess games of players rated ${levelLabel}: what you will actually meet.` : 'Over-the-board games of players rated 2200+.'} {res ? `${res.total.toLocaleString()} games.` : ''}</p>
      {busy && <p className="text-sm flex items-center gap-2"><Spinner /> Loading…</p>}
      {err && <p className="text-sm text-mistake">{err.message} {err.kind === 'token' && <a className="underline" href="#/settings">Settings</a>}</p>}
      {!busy && res && !shown.length && <p className="text-sm text-ink-400">No games from this position{tab === 'masters' ? ' at master level' : ' at your level'}.</p>}
      {!busy && shown.length > 0 && (
        <>
          {myTurn && yourMove && top && tab === 'masters' && top.san !== yourMove && <p className="mb-2 text-sm">Masters mostly play <b className="font-mono">{top.san}</b> here; you usually play <b className="font-mono">{yourMove}</b>.</p>}
          <div className="divide-y divide-ink-800">
            {shown.slice(0, 10).map((m) => {
              const pct = res!.total ? m.total / res!.total : 0;
              const sc = scoreFor(m, side);
              const notFaced = tab === 'level' && !myTurn && pct >= 0.08 && !faced.includes(m.san);
              return (
                <div key={m.uci} className="flex items-center gap-2 py-1.5">
                  <button className="w-16 text-left font-mono font-semibold hover:text-brass-300" onClick={() => onMove(m.san)}>{m.san}</button>
                  <span className="w-10 text-right text-xs tabular-nums text-ink-400">{Math.round(pct * 100)}%</span>
                  <span className="flex-1 flex h-2.5 overflow-hidden rounded-full" title={`White ${m.white} · draws ${m.draws} · Black ${m.black}`}>
                    <span className="bg-ink-100" style={{ width: `${(m.white / m.total) * 100}%` }} /><span className="bg-ink-500" style={{ width: `${(m.draws / m.total) * 100}%` }} /><span className="bg-ink-950 ring-1 ring-inset ring-ink-600" style={{ width: `${(m.black / m.total) * 100}%` }} />
                  </span>
                  <span className={`w-12 text-right text-xs tabular-nums ${sc >= 0.55 ? 'text-good' : sc <= 0.45 ? 'text-blunder' : 'text-ink-300'}`} title="Score for the side that plays this move">{Math.round(sc * 100)}%</span>
                  {notFaced && <a className="chip !text-[10px] text-mistake border-mistake/50 hover:border-mistake" title="Common at your level, but you haven't faced it yet: prepare" href={`#/play/moves/${encodeURIComponent([...uciPath, m.uci].join(','))}/${encodeURIComponent([...sanPath, m.san].slice(-3).join(' '))}/${color}`}>prepare</a>}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-ink-500">Tap a move to follow it. Bar: White wins / draws / Black wins. "prepare" = common at your level but not yet in your games: play it against a bot.</p>
        </>
      )}
      {tab === 'masters' && !busy && res && res.topGames.length > 0 && (
        <div className="mt-3">
          <div className="label mb-1">Guess the master's move</div>
          <div className="space-y-1">{res.topGames.slice(0, 6).map((g) => (
            <a key={g.id} href={`#/openings/guess/${g.id}/${sanPath.length}/${color}`} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-ink-800">
              <span className="truncate">{g.white.name} ({g.white.rating}) – {g.black.name} ({g.black.rating})</span>
              <span className="text-xs text-ink-400 shrink-0">{g.year ?? ''} · {g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½'}</span>
            </a>
          ))}</div>
          <p className="mt-1 text-[11px] text-ink-500">Replay a master game from this position: you guess every move of {color === 'w' ? 'White' : 'Black'}, and the coach scores your choices.</p>
        </div>
      )}
    </Card>
  );
}

/** Drill a repertoire hole: the position from your games, find the right move. */
function HoleDrill({ data, color, uci }: { data: AppData; color: 'w' | 'b'; uci: string }) {
  const coach = useCoach(data);
  const ucis = uci.split(',').filter(Boolean);
  const fen = useMemo(() => { const c = new Chess(); for (const u of ucis) tryMove(c, u); return c.fen(); }, [uci]);
  const hole = coach?.holes.find((h) => h.color === color && h.uciPath.join(',') === uci);
  const fixUci = useMemo(() => { if (!hole?.fix) return null; try { return new Chess(fen).move(hole.fix).lan; } catch { return null; } }, [hole?.fix, fen]);
  const myTurn = new Chess(fen).turn() === color;
  const [saved, setSaved] = useState(false);
  const san = useMemo(() => { const c = new Chess(); return ucis.map((u) => tryMove(c, u)?.san ?? u); }, [uci]);
  return (
    <div className="mx-auto w-full max-w-[1280px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <a href="#/openings/mine" className="text-xs text-ink-400">← Your lines</a>
      <h1 className="h-display text-xl sm:text-2xl">Repertoire hole</h1>
      <p className="text-sm text-ink-300 font-mono">{san.map((s, i) => `${i % 2 === 0 ? `${i / 2 + 1}.` : ''}${s}`).join(' ')}</p>
      {hole && <p className="mt-1 text-sm text-ink-200 max-w-3xl"><Explained text={hole.text} /></p>}
      <div className="mt-3">
        {myTurn && fixUci && <div className="mb-3 flex flex-wrap items-center gap-2">
          <button className="btn btn-sm" disabled={saved} onClick={async () => { await REP.put({ id: uid(), color, name: `Fix: ${san.slice(-3).join(' ')} ${hole?.fix ?? ''}`.trim(), moves: [...ucis, fixUci], source: 'custom', created: Date.now() }); setSaved(true); }}>{saved ? '✓ Added to My repertoire' : '+ Add this line to My repertoire'}</button>
          <span className="text-xs text-ink-400">It then comes back for practice with spaced repetition.</span></div>}
        {myTurn && fixUci ? <Solver ex={{ id: `hole-${color}-${uci}`, source: 'game', kind: 'opening', theme: 'opening', fen, solution: [fixUci], rating: 1200, phase: 'opening', prompt: 'This position comes up in your games. Find the move to play here.', explanation: hole?.text ?? '', goal: 'best', tolerance: 4, title: 'Repertoire hole' }} mode="opening" />
          : <Card><p className="text-sm">This is a line where your results are poor. Play it out against a bot that steers into it, with Coach mode on, and review the game afterwards.</p>
            <a className="btn btn-primary mt-3" href={`#/play/moves/${encodeURIComponent(uci)}/${encodeURIComponent(san.slice(-3).join(' '))}/${color}`}>Play this line vs a bot</a></Card>}
      </div>
    </div>
  );
}
