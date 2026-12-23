// "Good move, but there is a better one." Judges a move you try against the
// best one, and says in one sentence why the other move is better: what each
// trade wins, why the order of moves matters, what they answer, or the one
// thing that differs. `tease` never names the better move, so you can keep
// looking; `full` is for once you have found it or asked to see it.
import { Chess, type Square } from 'chess.js';
import type { UciEngine } from '../engine/uci';
import { scoreOf, winPct } from '../engine/uci';
import { PIECE_NAME, VAL, material, opp, pieces, sanOf, tryMove, attackedPieces } from '../chess/util';
import { moveGain } from '../chess/tactics';
import { after, analyzeCandidates, facts, type Candidate } from './compare';
import { IDEA, INSTEAD, centreStep, ideaShort, outcome, tactic } from './brief';
import { moveIdeas, biggestThreat, mobilityOf } from './positional';

export type TryVerdict = 'best' | 'good' | 'bad';
export interface Why { kind: 'mate' | 'order' | 'trade' | 'reply' | 'other'; tease: string; full: string }
export interface Try extends Why { verdict: TryVerdict; mine: Candidate; best: Candidate }

/** Both scores from the mover's side, in centipawns. */
export function judge(bestCp: number, mineCp: number): TryVerdict {
  const mates = (cp: number) => cp >= 9000;
  if (mineCp >= bestCp || (mates(bestCp) && mates(mineCp))) return 'best';
  const loss = winPct(bestCp) - winPct(mineCp);
  if (loss <= 1 && !mates(bestCp)) return 'best';
  return loss < 10 ? 'good' : 'bad';
}

const caps = (t: string) => t[0].toUpperCase() + t.slice(1);

/** Why `best` is better than `mine`, both played from `fen`. */
export function whyBetter(fen: string, best: Candidate, mine: Candidate): Why {
  const B = best.san, M = mine.san;
  const start = new Chess(fen), me = start.turn(), them = opp(me);
  const mineAfter = after(fen, [mine.uci]);
  const reply = mine.pv[1], replySan = reply ? sanOf(mineAfter.fen(), reply) : '';

  // Right idea, wrong order: your move comes later in the best line.
  const taken = start.get(best.uci.slice(2, 4) as Square), bestAfter = after(fen, [best.uci]);
  const answers = !!reply && (!!mineAfter.get(reply.slice(2, 4) as Square) || /[+#]/.test(replySan)); // a capture or a check, not just any move
  const later = [2, 4].find((i) => best.pv[i] === mine.uci);
  if (later && (bestAfter.isCheck() || taken || answers) && start.get(mine.uci.slice(0, 2) as Square)?.type === after(fen, best.pv.slice(0, later)).get(mine.uci.slice(0, 2) as Square)?.type) {
    const c = bestAfter;
    const stopped = reply && !c.moves({ verbose: true }).some((x) => x.lan === reply);
    const mated = mine.cp <= -9000 && best.cp > -9000 && !!replySan;
    const why = mated ? `after ${M} at once, ${replySan} ${replySan.endsWith('#') ? 'is checkmate' : 'leads to checkmate'}.`
      : c.isCheck() ? `it is check${stopped ? `, so they have no time for ${replySan}` : ''}.`
      : taken ? `it takes the ${PIECE_NAME[taken.type]} out of the way${replySan && stopped ? ` and stops ${replySan}` : ''}.`
        : `after ${M} at once, they have ${replySan}.`;
    return { kind: 'order', tease: `${mated ? 'That allows a checkmate.' : 'Right idea, wrong order.'} Another move has to come first.`, full: `Right idea, wrong order. ${B} comes first: ${why}` };
  }
  if (mine.cp <= -9000 && best.cp > -9000) return { kind: 'mate', tease: 'That allows a checkmate.', full: `${M} allows a checkmate. ${B} stops it.` };
  if (best.cp >= 9000 && mine.cp < 9000) return { kind: 'mate', tease: 'There is a forced checkmate here.', full: `${B} forces checkmate. ${M} lets them out.` };

  const ob = outcome(fen, best.pv), om = outcome(fen, mine.pv);
  // Their answer explains more than the material it wins. It does something it could not do after the best move.
  const back = !!start.get(mine.uci.slice(2, 4) as Square) && reply?.slice(2, 4) === mine.uci.slice(2, 4); // just taking back
  const either = !!reply && bestAfter.moves({ verbose: true }).some((x) => x.lan === reply) && moveGain(bestAfter.fen(), reply) >= moveGain(mineAfter.fen(), reply); // it works against both moves
  if (reply && !back && !either && (ob.delta <= 0 || ob.delta <= om.delta)) {
    const t = tactic(mineAfter.fen(), reply, me);
    const plain = !!t && t.startsWith('wins') && ob.delta > om.delta; // no fork or pin: counting the whole line says more
    if (t && !plain && moveGain(mineAfter.fen(), reply) >= 1) return { kind: 'reply', tease: `Then ${replySan} ${t}.`, full: `After ${M}, ${replySan} ${t}. ${B} avoids that.` };
  }
  // What each line wins or loses.
  if (ob.delta > om.delta) {
    const first = ob.text === 'wins nothing' ? `${B} keeps everything safe.` : `${B} ${ob.delta < 0 ? 'only ' : ''}${ob.text}.`;
    return { kind: 'trade',
      tease: om.delta > 0 ? `That ${om.text}. You can win more.` : om.delta < 0 ? `That ${om.text}.` : ob.delta > 0 ? 'You can win something here.' : 'You can do better with the captures.',
      full: `${first} ${M} ${om.delta > 0 ? `only ${om.text}` : om.text}.` };
  }
  return { kind: 'other', ...difference() };

  function difference(): { tease: string; full: string } {
    const f0 = facts(start, me), a = facts(after(fen, best.pv.slice(0, 2)), me), b = facts(after(fen, mine.pv.slice(0, 2)), me);
    const bad = (t: string) => ({ tease: `That ${t}.`, full: `${M} ${t}. ${B} does not.` });
    const good = (tease: string, t: string) => ({ tease, full: `${B} is better. ${caps(t)}` });
    const m = material(start), lead = me === 'w' ? m.w - m.b : m.b - m.w;
    const swap = (u: string) => { const x = start.get(u.slice(2, 4) as Square), y = start.get(u.slice(0, 2) as Square); return !!x && x.type !== 'p' && y && VAL[x.type] === VAL[y.type]; };
    if (swap(best.uci) && !swap(mine.uci) && lead >= 2) return good('You are ahead, so trades help you.', 'you are ahead, so trading pieces makes the win easier.');
    if (swap(mine.uci) && !swap(best.uci) && lead <= -2) return { tease: 'You are behind, so keep the pieces on.', full: `${M} trades pieces, and you are behind. ${B} keeps more on the board.` };
    if (b.loose.length > a.loose.length) {
      const n = PIECE_NAME[b.loose[0].type as 'q'];
      return { tease: `Then your ${n} is under attack.`, full: `After ${M}${replySan ? ` and ${replySan}` : ''}, your ${n} is under attack. ${B} is safer.` };
    }
    if (f0.castle && a.castle && !b.castle && !M.startsWith('O-O')) return bad('gives up castling');
    if (b.shield < a.shield && b.shield < f0.shield && !B.startsWith('O-O')) return bad('opens up your king');
    if (b.doubled > a.doubled) return bad('leaves you with doubled pawns');
    if (b.isolated > a.isolated) return bad('leaves you with a pawn no other pawn can protect');
    if (b.oppPassed > a.oppPassed) return bad('gives them a passed pawn');
    // What the better move does that yours does not.
    const keys = new Set(moveIdeas(fen, mine.uci).map((x) => x.key));
    const idea = moveIdeas(fen, best.uci).find((x) => x.weight > 0 && !keys.has(x.key));
    const th = idea?.key === 'stops_threat' ? biggestThreat(fen, them) : null;
    if (th) return { tease: 'First see what they are threatening.', full: `${B} stops their threat of ${th.san}. ${M} does not.` };
    const mineTh = idea?.key === 'threat' && !bestAfter.isGameOver() ? biggestThreat(bestAfter.fen(), me) : null;
    if (mineTh) return good(INSTEAD.threat, `it threatens ${mineTh.san}.`);
    if (idea?.key === 'space' && centreStep(me, best.uci.slice(2, 4))) return good('You could have fought for the centre.', 'it fights for the centre.');
    if (idea && IDEA[idea.key]) return good(INSTEAD[idea.key] ?? 'Look for a more active move.', IDEA[idea.key](PIECE_NAME[start.get(best.uci.slice(0, 2) as Square)!.type]));
    // A line opened for one of your pieces.
    const ca = bestAfter, cb = mineAfter;
    const opened = pieces(ca, me).filter((p) => 'bqr'.includes(p.type) && cb.get(p.square)?.type === p.type && p.square !== best.uci.slice(2, 4))
      .map((p) => ({ p, gain: mobilityOf(ca, p.square) - mobilityOf(cb, p.square) })).sort((x, y) => y.gain - x.gain)[0];
    if (opened && opened.gain >= 3) return good(`Your ${PIECE_NAME[opened.p.type]} could use an open line.`, `it opens a line for your ${PIECE_NAME[opened.p.type]}.`);
    if (a.bishops === 2 && b.bishops < 2) return good('Your two bishops work well together.', 'you keep both bishops.');
    if (a.center - b.center >= 2) return good('Look at the centre.', 'it controls more of the centre.');
    if (a.mobility - b.mobility >= 5) return good('Your pieces could have more room.', 'your pieces get more room.');
    if (attackedPieces(ca, best.uci.slice(2, 4) as Square).filter((p) => p.color === them).length) return good('Look for a more active move.', 'your pieces are more active.');
    return good('There is a more useful move.', winPct(best.cp) - winPct(mine.cp) < 5 ? 'the difference is small here.' : replySan ? `after ${M}, ${replySan} gives them an easier game.` : 'your pieces work better together.');
  }
}

/** Search both moves equally deep and judge yours. `line`: the whole answer when it is known (a puzzle), so a deep sacrifice counts for what it wins in the end. */
export async function judgeTry(engine: UciEngine, fen: string, bestUci: string, uci: string, depth = 14, line?: string[]): Promise<Try> {
  const c = new Chess(fen);
  const mv = tryMove(c, uci);
  if (!mv) throw new Error('illegal move');
  const quick = (cp: number): Try => { const x = { uci, san: mv.san, cp, pv: [uci] }; const t = ideaShort(fen, uci, true); return { verdict: 'best', kind: 'other', tease: t, full: t, mine: x, best: x }; };
  if (c.isCheckmate()) return quick(10000);
  if (uci === bestUci) return quick(0);
  const cs = await analyzeCandidates(engine, fen, [bestUci, uci], depth);
  const best = cs.find((x) => x.uci === bestUci), mine = cs.find((x) => x.uci === uci);
  if (!best || !mine) throw new Error('no line');
  if (line && line.length % 2 === 1) {
    const end = new Chess(fen);
    if (line.every((u) => tryMove(end, u))) {
      const l = end.isGameOver() ? null : (await engine.analyze(end.fen(), { depth })).lines[0];
      const cp = end.isCheckmate() ? 10000 - line.length : l ? -scoreOf(l) : 0;
      if (cp > best.cp) { best.cp = cp; best.pv = [...line, ...(l?.pv ?? [])]; }
    }
  }
  const verdict = judge(best.cp, mine.cp);
  if (verdict === 'best') { const t = ideaShort(fen, uci, true); return { verdict, kind: 'other', tease: t, full: t, mine, best }; }
  return { verdict, ...whyBetter(fen, best, mine), mine, best };
}

/** What the coach says after a try that is not the best move. */
export function tryWords(t: Pick<Try, 'verdict' | 'tease'> & { mine: { san: string } }): { headline: string; body: string } {
  return t.verdict === 'good' ? { headline: `${t.mine.san} is good, but there is a better move.`, body: `${t.tease} Try again.` }
    : { headline: `${t.mine.san} is not the move.`, body: `${t.tease} Try again.` };
}
