import { Explained } from '../ui/Explained';
// AI COACH: explore any position on the board and ask questions about it.
// The built-in coach works offline from Stockfish analysis; with an Anthropic
// API key (Settings) answers come from Claude, grounded in the same engine tools.
import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../ui/Board';
import { EvalBar } from '../ui/EvalBar';
import { Page, BoardLayout, Panel, More, Spinner, Toggle } from '../ui/common';
import { CoachSays } from '../ui/Coach';
import { useAppData } from '../services/data';
import { coachEngine } from '../engine/browser';
import { scoreOf, formatScore, type EvalLine } from '../engine/uci';
import { answer, extractMove } from '../coach/assistant';
import { judge, whyBetter } from '../coach/better';
import { ideaShort } from '../coach/brief';
import { tryIdea } from '../coach/teach';
import { levelFor } from '../coach/explain';
import { apiKey } from '../store/settings';
import { chats } from '../store/db';
import { tryMove, sanOf, pvToSan, formatLine, START_FEN, uid, isSanePosition } from '../chess/util';
import { WEAKNESS } from '../training/themes';
import type { Arrow } from '../ui/Board';

interface Msg { role: 'user' | 'assistant'; text: string; more?: string; fen?: string; source?: string }

export function CoachPage({ fenParam }: { fenParam?: string }) {
  const [data] = useAppData();
  const [root, setRoot] = useState(() => (fenParam && isSanePosition(fenParam) ? new Chess(fenParam).fen() : START_FEN));
  const [moves, setMoves] = useState<string[]>([]);
  const [flip, setFlip] = useState(false);
  const [live, setLive] = useState(true);
  const [talk, setTalk] = useState(true);
  const [lines, setLines] = useState<EvalLine[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | undefined>();
  const [fenInput, setFenInput] = useState('');
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [tab, setTab] = useState('chat');
  const [fenErr, setFenErr] = useState(false);
  const [threadId] = useState(() => uid());
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { apiKey.get().then(setKey); }, []);
  const c = new Chess(root);
  for (const m of moves) tryMove(c, m);
  const fen = c.fen();
  const side = c.turn();

  // Live engine lines for the current position
  useEffect(() => {
    if (!live || c.isGameOver()) { setLines([]); return; }
    let cancelled = false;
    coachEngine.stop();
    const t = setTimeout(() => {
      coachEngine.analyze(fen, { depth: 18, multipv: 3, onInfo: (ls) => { if (!cancelled) setLines([...ls]); } })
        .then((r) => { if (!cancelled) setLines(r.lines); }).catch(() => undefined);
    }, 150);
    return () => { cancelled = true; clearTimeout(t); coachEngine.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, live]);
  useEffect(() => { if (innerWidth < 1024 && !msgs.slice(-2).some((m) => m.role === 'user')) return; endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [msgs.length, busy]);

  if (!data) return <Page title="Ask the coach"><Spinner /></Page>;
  const level = levelFor(data.strength.rating, data.settings.coachLevel);
  const useClaude = !!key && data.settings.aiEnabled;
  const sign = side === 'w' ? 1 : -1;
  const evalW = lines[0] ? scoreOf(lines[0]) * sign : null;

  // Talk me through it: every move played on the board gets a plain-words verdict.
  async function commentOn(before: string, u: string) {
    setBusy(true);
    try {
      const v = await tryIdea(coachEngine, before, u, level);
      const lines = ['What happens next:', ...v.story.map((st, i) => `${i + 1}. ${st.text}`), `Result: ${v.result}.`];
      if (v.compare && !v.compare.equal) lines.push('', `Why ${v.compare.better.san} is better:`, ...v.compare.reasons.map((r) => `- ${r}`));
      if (v.better) lines.push('', `Better was ${v.better.san}:`, ...v.better.story.slice(0, 4).map((st, i) => `${i + 1}. ${st.text}`), `Result: ${v.better.result}.`);
      const san = sanOf(before, u);
      const text = v.compare && !v.compare.equal && v.compare.worse.uci === u
        ? `${judge(v.compare.better.cp, v.compare.worse.cp) === 'bad' ? `${san} is not good.` : `${san} is good, but there is a better move.`} ${whyBetter(before, v.compare.better, v.compare.worse).full}` : `${san} is a good move. ${ideaShort(before, u, true)}`;
      setMsgs((m) => [...m, { role: 'assistant', text, more: lines.join('\n'), source: 'Move check (Stockfish)' }]);
    } catch { /* position changed */ } finally { setBusy(false); }
  }

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    const um: Msg = { role: 'user', text: q, fen };
    const next = [...msgs, um];
    setMsgs(next); setInput(''); setBusy(true);
    coachEngine.stop();
    try {
      let text: string, source: string, more: string | undefined;
      if (useClaude) {
        const profileText = data!.profile.top.map((w) => `- ${w.label} (${w.status}, ${w.incidents} incidents): ${WEAKNESS[w.key]?.lesson}`).join('\n');
        const { askClaude } = await import('../coach/llm'); // the Anthropic SDK loads only when used
        text = await askClaude(key!, data!.settings.aiModel, coachEngine, { fen, level, rating: data!.strength.rating, profileText }, msgs.map((m) => ({ role: m.role, text: m.text })), q);
        source = 'Claude + Stockfish';
      } else {
        // "Was Nf3 a good move?" is about the position before it.
        const before = lastMoveSan && q.includes(lastMoveSan) && !extractMove(c, q);
        const p = new Chess(root); for (const m of moves.slice(0, -1)) tryMove(p, m);
        const r = await answer(coachEngine, before ? p.fen() : fen, q, level);
        text = r.text; more = r.more; source = 'Built-in coach (Stockfish)';
        setArrows((r.arrows ?? []).map((a) => ({ from: a.from, to: a.to, color: a.color as Arrow['color'] })));
      }
      const all = [...next, { role: 'assistant' as const, text, more, source }];
      setMsgs(all);
      await chats.put({ id: threadId, title: q.slice(0, 60), fen: root, updated: Date.now(), messages: all.map(({ role, text: t, fen: f }) => ({ role, text: t, fen: f })) });
    } catch (e) {
      setMsgs([...next, { role: 'assistant', text: `Sorry: ${(e as Error).message}`, source: 'error' }]);
    } finally { setBusy(false); }
  }

  const lastMoveSan = c.history().slice(-1)[0];
  const suggestions = [
    'What is the best move here, and why?',
    'What is my opponent threatening?',
    'What is the plan in this position?',
    lastMoveSan ? `Was ${lastMoveSan} a good move?` : 'Who is better?',
  ];
  const undo = () => { setMoves(moves.slice(0, -1)); setArrows([]); };
  return (
    <BoardLayout
      board={<div className="flex w-full gap-1.5 wide:gap-2">
        {live && <EvalBar cp={evalW} flipped={flip} />}
        <div className="min-w-0 flex-1"><Board fen={fen} orientation={flip ? 'black' : 'white'} movable="both" onMove={(u) => { setMoves([...moves, u]); setArrows([]); if (talk) void commentOn(fen, u); }}
          lastMove={moves.length ? [moves[moves.length - 1].slice(0, 2), moves[moves.length - 1].slice(2, 4)] : undefined} arrows={arrows.length ? arrows : lines[0] && live ? [{ from: lines[0].pv[0].slice(0, 2), to: lines[0].pv[0].slice(2, 4), color: 'blue' }] : []}
          theme={data.settings.boardTheme} coords={data.settings.showCoords} /></div>
      </div>}
      panel={
        <Panel title="Ask the coach" icon="chat" tabs={[{ id: 'chat', label: 'Chat', icon: 'chat' }, { id: 'position', label: 'Position', icon: 'sliders' }]} tab={tab} onTab={setTab}
          footer={<div className="space-y-2">
            <div className="flex gap-1.5"><button className="btn btn-sm flex-1" onClick={undo} disabled={!moves.length}>Take back</button><button className="btn btn-sm flex-1" onClick={() => { setMoves([]); setArrows([]); }} disabled={!moves.length}>Start over</button><button className="btn btn-sm flex-1" onClick={() => setFlip(!flip)}>Flip board</button></div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setTab('chat'); void ask(input); }}>
              <input className="input" placeholder="Ask a question" aria-label="Ask a question" value={input} onChange={(e) => setInput(e.target.value)} />
              <button className="btn btn-primary" disabled={busy || !input.trim()}>Ask</button>
            </form>
          </div>}>
          {tab === 'chat' ? <div className="space-y-3">
            <CoachSays size={48} text={"Set up a position and ask me about it. What's the best move? What do they threaten?"} />
            {msgs.map((m, i) => m.role === 'user'
              ? <div key={i} className="flex justify-end"><div className="max-w-[85%] rounded-lg bg-[#45753c] px-3.5 py-2.5 text-sm text-white">{m.text}</div></div>
              : <CoachSays key={i} size={40}><span className="block whitespace-pre-wrap"><Explained text={m.text} /></span>{m.more && <More className="mt-1"><span className="block whitespace-pre-wrap text-sm"><Explained text={m.more} /></span></More>}</CoachSays>)}
            {busy && <div className="flex items-center gap-2 text-sm text-ink-300"><Spinner /> Thinking</div>}
            <div className="flex flex-wrap gap-1.5">{suggestions.map((s) => <button key={s} className="btn btn-sm" disabled={busy} onClick={() => ask(s)}>{s}</button>)}</div>
            <div ref={endRef} />
          </div> : <div className="space-y-4">
            <div>
              <Toggle on={talk} onChange={setTalk} label="Explain my moves" sub="A comment on every move you play here" />
              <Toggle on={live} onChange={setLive} label="Engine" sub="Evaluation bar and the best lines" />
            </div>
            {live && lines.length > 0 && <div className="space-y-1.5">{lines.map((l, i) => <div key={i} className="flex gap-2 rounded-lg bg-ink-900 px-2 py-1.5 text-sm"><span className="w-12 shrink-0 font-extrabold tabular-nums">{formatScore(scoreOf(l) * sign)}</span><span className="font-bold text-ink-200">{formatLine(fen, pvToSan(fen, l.pv, 10))}</span></div>)}</div>}
            <div><h2 className="mb-2 text-sm font-extrabold">Load a position (FEN)</h2>
              <div className="flex gap-2"><input className="input" aria-label="FEN" value={fenInput} onChange={(e) => { setFenInput(e.target.value); setFenErr(false); }} /><button className="btn" onClick={() => { const f = fenInput.trim(); if (!isSanePosition(f)) { setFenErr(true); return; } setRoot(new Chess(f).fen()); setMoves([]); setFenInput(''); }}>Load</button></div>
              {fenErr && <p className="mt-1 text-sm text-blunder">That is not a legal position. Check the kings, the pawns and whose move it is.</p>}
              <button className="btn btn-sm mt-2" onClick={() => navigator.clipboard?.writeText(fen)}>Copy this position</button></div>
            <p className="text-xs text-ink-300">{useClaude ? `Answers come from Claude (${data.settings.aiModel}), checked with Stockfish.` : <>Answers come from the built-in coach, which works offline with Stockfish. For free conversation, add an Anthropic API key in <a className="underline" href="#/settings">Settings</a>.</>}</p>
          </div>}
        </Panel>
      } />
  );
}
