// Guess the master's move: replay a master game from your opening, guessing
// every move of your side. The master's move scores 2; a move Stockfish rates
// about as good scores 1 ("good alternative"); anything else scores 0, and the
// coach shows what the master played and why it matters.
import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from './Board';
import { BoardLayout, Panel, Spinner, Empty } from './common';
import { go } from '../services/router';
import { CoachSays } from './Coach';
import { Explained } from './Explained';
import { fetchMasterPgn, ExplorerError } from '../services/explorer';
import { coachEngine } from '../engine/browser';
import { scoreOf, winPct } from '../engine/uci';
import { describeMove } from '../coach/teach';
import { moveIdeas } from '../coach/positional';
import { sentence } from '../coach/voice';
import { tryMove, uid } from '../chess/util';
import { attempts as AT } from '../store/db';
import { playSound } from '../services/sound';
import type { AppData } from '../services/data';

const MAX_GUESSES = 20;

export function GuessMaster({ data, id, startPly, color }: { data: AppData; id: string; startPly: number; color: 'w' | 'b' }) {
  const [pgn, setPgn] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { fetchMasterPgn(id).then(setPgn).catch((e) => setErr(e instanceof ExplorerError ? e.message : String(e))); }, [id]);
  const game = useMemo(() => {
    if (!pgn) return null;
    const c = new Chess();
    try { c.loadPgn(pgn); } catch { return null; }
    const h = c.history({ verbose: true });
    const fens = [new Chess().fen(), ...h.map((m) => m.after)];
    return { h, fens, headers: c.getHeaders() };
  }, [pgn]);
  const [ply, setPly] = useState(startPly);
  const [score, setScore] = useState({ pts: 0, max: 0, guesses: 0 });
  const [fb, setFb] = useState<{ ok: 0 | 1 | 2; text: string; arrow?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // Advance past the opponent's moves to your next turn.
  useEffect(() => {
    if (!game || done) return;
    const turn = ply % 2 === 0 ? 'w' : 'b';
    if (ply >= game.h.length || score.guesses >= MAX_GUESSES) { finish(); return; }
    if (turn !== color) { const t = setTimeout(() => { playSound('move'); setPly(ply + 1); }, 450); return () => clearTimeout(t); }
  }, [ply, game, done]);
  if (err) return <div className="p-6"><Empty>{err} <a className="underline" href="#/settings">Settings</a></Empty></div>;
  if (!game) return <div className="p-8 flex items-center gap-2"><Spinner /> Loading the master game…</div>;
  const hd = game.headers;
  const fen = game.fens[Math.min(ply, game.fens.length - 1)];
  const last = ply > 0 ? game.h[ply - 1] : undefined;
  function finish() {
    if (done) return;
    setDone(true);
    if (score.max) void AT.add({ id: uid(), exerciseId: `guess-${id}`, date: Date.now(), success: score.pts / score.max >= 0.6, timeMs: 0, theme: 'guess_master', kind: 'drill', rating: 1700, hints: 0, mode: 'drill' });
  }
  async function guess(u: string) {
    if (busy || fb || done) return;
    const master = game!.h[ply];
    const masterUci = master.lan;
    setBusy(true);
    let ok: 0 | 1 | 2 = 0;
    let text: string;
    if (u === masterUci) { ok = 2; text = `${master.san}: exactly what ${color === 'w' ? hd.White : hd.Black} played! ${ideaOf(fen, masterUci)}`; }
    else {
      const c = new Chess(fen); const mv = tryMove(c, u);
      try {
        const [a, b] = await Promise.all([coachEngine.analyze(new Chess(master.after).fen(), { depth: 11 }), mv ? coachEngine.analyze(c.fen(), { depth: 11 }) : Promise.resolve(null)]);
        const masterScore = -scoreOf(a.lines[0]), mine = b ? -scoreOf(b.lines[0]) : -9999;
        if (mv && winPct(masterScore) - winPct(mine) < 4) ok = 1;
      } catch { /* engine busy: score as a miss */ }
      text = ok === 1 ? `${mv?.san} is a good alternative (Stockfish rates it about as high). The master chose ${master.san}: ${ideaOf(fen, masterUci)}` : `The master played ${master.san}. ${ideaOf(fen, masterUci)}`;
    }
    playSound(ok === 2 ? 'good' : ok === 1 ? 'move' : 'bad');
    setScore((s) => ({ pts: s.pts + ok, max: s.max + 2, guesses: s.guesses + 1 }));
    setFb({ ok, text, arrow: ok === 2 ? undefined : masterUci });
    setBusy(false);
  }
  const yourTurn = !done && ply < game.h.length && (ply % 2 === 0 ? 'w' : 'b') === color;
  return (
    <BoardLayout
      board={<Board fen={fen} orientation={color === 'w' ? 'white' : 'black'} movable={yourTurn && !fb && !busy ? (color === 'w' ? 'white' : 'black') : 'none'} onMove={guess}
        lastMove={last ? [last.from, last.to] : undefined} arrows={fb?.arrow ? [{ from: fb.arrow.slice(0, 2), to: fb.arrow.slice(2, 4), color: 'green' }] : []} theme={data.settings.boardTheme} coords={data.settings.showCoords} />}
      panel={(
        <Panel title="Guess the master's move" icon="trophy" back="openings/mine" footer={fb ? <button className="btn btn-primary w-full" onClick={() => { setFb(null); setPly(ply + 1); playSound('move'); }}>Continue</button> : done ? <button className="btn btn-primary w-full" onClick={() => go('openings/mine')}>Done</button> : undefined}>
          <p className="font-extrabold">{hd.White} – {hd.Black}</p>
          <p className="text-xs text-ink-300">{[hd.Date?.slice(0, 4), hd.Event].filter(Boolean).join(' · ')}{hd.Date || hd.Event ? ' · ' : ''}you play {color === 'w' ? 'White' : 'Black'}</p>
          <div className="my-4 flex items-end justify-between rounded-lg bg-ink-900 p-3"><span className="text-3xl font-extrabold tabular-nums">{score.pts}<span className="text-lg text-ink-300">/{score.max}</span></span><span className="text-sm text-ink-300">Move {score.guesses} of {Math.min(MAX_GUESSES, Math.ceil((game.h.length - startPly) / 2))}</span></div>
          {done ? <CoachSays mood={score.max && score.pts / score.max >= 0.6 ? 'cool' : 'happy'} text={`${score.pts} of ${score.max} points (${score.max ? Math.round((score.pts / score.max) * 100) : 0}%). Playing through master games shows you the plans behind your opening.`} />
            : fb ? <CoachSays mood={fb.ok === 2 ? 'cool' : fb.ok === 1 ? 'happy' : 'concerned'}><b className="block text-base">{fb.ok === 2 ? '+2 points' : fb.ok === 1 ? '+1 point' : 'No points'}</b><Explained text={fb.text} /></CoachSays>
              : <CoachSays mood="thinking" text={busy ? 'Checking your move…' : yourTurn ? 'What would the master play?' : 'They are moving…'} />}
          {last && !done && <div className="mt-4 rounded-lg bg-ink-900 p-3 text-sm"><span className="label">Last move</span><p className="text-ink-200"><Explained text={describeMove(game.fens[ply - 1], last.lan, color)} /></p></div>}
        </Panel>
      )}
    />
  );
}
function ideaOf(fen: string, uci: string) {
  const ids = moveIdeas(fen, uci);
  return ids.length ? sentence(ids[0].text) : '';
}
