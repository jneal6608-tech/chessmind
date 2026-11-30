// Guess the master's move: replay a master game from your opening, guessing
// every move of your side. The master's move scores 2; a move Stockfish rates
// about as good scores 1 ("good alternative"); anything else scores 0, and the
// coach shows what the master played and why it matters.
import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from './Board';
import { Card, Spinner, Empty } from './common';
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
    <div className="mx-auto w-full max-w-[1280px] px-2 sm:px-6 py-3 sm:py-6 fade-in">
      <a href="#/openings/mine" className="text-xs text-ink-400">← Your lines</a>
      <h1 className="h-display text-xl sm:text-2xl">Guess the master's move</h1>
      <p className="text-sm text-ink-300">{hd.White} – {hd.Black}{hd.Date ? `, ${hd.Date.slice(0, 4)}` : ''}{hd.Event ? ` · ${hd.Event}` : ''} · you play {color === 'w' ? 'White' : 'Black'}</p>
      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
        <div className="mx-auto w-full max-w-[min(100%,calc(100vh-190px))]">
          <Board fen={fen} orientation={color === 'w' ? 'white' : 'black'} movable={yourTurn && !fb && !busy ? (color === 'w' ? 'white' : 'black') : 'none'} onMove={guess}
            lastMove={last ? [last.from, last.to] : undefined} arrows={fb?.arrow ? [{ from: fb.arrow.slice(0, 2), to: fb.arrow.slice(2, 4), color: 'green' }] : []} theme={data.settings.boardTheme} coords={data.settings.showCoords} />
        </div>
        <div className="space-y-3">
          <Card>
            <div className="flex justify-between text-sm"><span className="label">Score</span><span className="tabular-nums font-semibold">{score.pts}/{score.max} · {score.guesses}/{Math.min(MAX_GUESSES, Math.ceil((game.h.length - startPly) / 2))} moves</span></div>
            {!done && !fb && <p className="mt-2 text-sm">{busy ? 'Checking…' : yourTurn ? `Move ${Math.floor(ply / 2) + 1}: what would the master play?` : 'Opponent is moving…'}</p>}
            {fb && <>
              <p className={`mt-2 text-sm font-semibold ${fb.ok === 2 ? 'text-good' : fb.ok === 1 ? 'text-brass-300' : 'text-mistake'}`}>{fb.ok === 2 ? '+2' : fb.ok === 1 ? '+1' : '0'}</p>
              <p className="text-sm text-ink-200"><Explained text={fb.text} /></p>
              <button className="btn btn-primary mt-3 w-full" onClick={() => { setFb(null); setPly(ply + 1); playSound('move'); }}>Continue</button>
            </>}
          </Card>
          {done && <CoachSays mood={score.max && score.pts / score.max >= 0.6 ? 'cool' : 'thinking'} text={`Done: ${score.pts} of ${score.max} points (${score.max ? Math.round((score.pts / score.max) * 100) : 0}%). Master games show the plans behind your opening: the more of these you play through, the more natural those plans become.`} />}
          {last && <Card><div className="label mb-1">Last move</div><p className="text-xs text-ink-300"><Explained text={describeMove(game.fens[ply - 1], last.lan, color)} /></p></Card>}
        </div>
      </div>
    </div>
  );
}
function ideaOf(fen: string, uci: string) {
  const ids = moveIdeas(fen, uci);
  return ids.length ? sentence(ids[0].text) : '';
}
