// The built-in coach: answers common questions about a position from engine
// facts, with no external service. Unknown questions get the full summary.
import { Chess } from 'chess.js';
import type { UciEngine } from '../engine/uci';
import { scoreOf, formatScore } from '../engine/uci';
import { positionFacts, type PositionFacts } from './position';
import { sanOf, pvToSan, formatLine, colorName, fenAfter } from '../chess/util';
import { detectMotifs } from '../chess/motifs';
import { verdictWords, type CoachLevel } from './explain';
import { narrate, settle, lineResult, describeMove } from './teach';
import { nullMoveFen } from '../chess/util';
import { ideaShort, tactic } from './brief';
import { judge, whyBetter } from './better';

export interface CoachReply { /** One or two short sentences. */ text: string; /** The details, shown on request. */ more?: string; arrows?: { from: string; to: string; color: string }[]; facts?: PositionFacts }

export async function answer(engine: UciEngine, fen: string, question: string, level: CoachLevel): Promise<CoachReply> {
  const q = question.toLowerCase();
  const c = new Chess(fen);
  const facts = await positionFacts(engine, fen, 14);
  if (facts.status) return { text: facts.status, facts };
  const side = c.turn();
  const best = facts.bestMoves[0];
  const arrows = [{ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), color: 'green' }];
  // "Why is Nf3 bad / what about Nf3 / is Nf3 good"
  const moveAsked = extractMove(c, question);
  if (moveAsked) {
    const uci = moveAsked;
    const san = sanOf(fen, uci);
    const after = fenAfter(fen, uci)!;
    const r = await engine.analyze(after, { depth: 14, multipv: 1 });
    const sign = side === 'w' ? 1 : -1;
    const v = -scoreOf(r.lines[0]) * sign; // white view
    const bestV = facts.evalWhite;
    const loss = (bestV - v) * sign;
    const reply = pvToSan(after, r.lines[0]?.pv ?? [], 6);
    const motifs = detectMotifs(fen, uci).map((m) => m.text);
    const refute = r.lines[0]?.pv[0] ? detectMotifs(after, r.lines[0].pv[0]).map((m) => m.text) : [];
    let t = `${san}: the engine gives ${formatScore(v)} after it, so ${verdictWords(v, side)}. `;
    if (best.uci === uci) t += 'That is the engine\'s top choice. ';
    else if (loss < 30) t += `That is about as good as the top choice ${best.san} (${best.eval}). `;
    else t += `The top choice ${best.san} is ${(loss / 100).toFixed(1)} pawns better (${best.eval}). `;
    if (motifs.length) t += `What ${san} does: ${motifs.join('; ')}. `;
    if (reply.length && loss >= 30) t += `The best reply is ${formatLine(after, reply.slice(0, level === 'beginner' ? 3 : 6))}${refute.length ? `: ${refute.join('; ')}` : ''}.`;
    arrows.push({ from: uci.slice(0, 2), to: uci.slice(2, 4), color: loss >= 100 ? 'red' : 'blue' });
    const pv = [uci, ...(r.lines[0]?.pv ?? [])], cpMine = v * sign, cpBest = Math.max(bestV * sign, cpMine);
    const verdict = best.uci === uci ? 'best' : judge(cpBest, cpMine);
    const short = verdict === 'best' ? `Yes, ${san} is ${best.uci === uci ? 'the best move' : 'as good as anything'}. ${ideaShort(fen, uci, true)}`
      : `${verdict === 'good' ? `${san} is good, but there is a better move.` : `No, ${san} is not good.`} ${whyBetter(fen, { uci: best.uci, san: best.san, cp: cpBest, pv: (await engine.analyze(fen, { depth: 14 })).lines[0]?.pv ?? [best.uci] }, { uci, san, cp: cpMine, pv }).full}`;
    return { text: short, more: t.trim(), arrows, facts };
  }
  if (/threat|threaten|danger|attack(ing)? me|what does .* want/.test(q)) {
    if (!facts.threat) return { text: 'There is no serious threat right now.', more: `If ${colorName(side)} passed, the opponent would gain less than a pawn. ${facts.loosePieces.length ? 'But watch: ' + facts.loosePieces.join('; ') + '.' : ''}`, facts };
    const nm = nullMoveFen(fen);
    const tUci = nm ? (await engine.analyze(nm, { depth: 12 })).lines[0]?.pv[0] : undefined;
    const said = nm && tUci ? describeMove(nm, tUci, side) : `They play ${facts.threat.san}.`;
    const how = nm && tUci ? tactic(nm, tUci, side) : null;
    return { text: `They threaten ${facts.threat.san}${how ? `, which ${how}` : ''}. ${best.san} deals with it.`, more: `If you ignore it, here's their threat: ${said} That would cost you about ${facts.threat.gain} pawns' worth.\nThe best way to deal with it: ${describeMove(fen, best.uci, side)}`, arrows: tUci ? [...arrows, { from: tUci.slice(0, 2), to: tUci.slice(2, 4), color: 'red' }] : arrows, facts };
  }
  if (/plan|idea|strateg|what should i do|how (do|should) i (continue|play)/.test(q)) {
    const t = [`${verdictWords(facts.evalWhite, side)[0].toUpperCase()}${verdictWords(facts.evalWhite, side).slice(1)} (${facts.evalText}).`];
    if (facts.threat) t.push(`First, handle the threat ${facts.threat.san}.`);
    t.push(`Engine's main line: ${best.line}.`);
    if (best.ideas.length) t.push(`The idea: ${best.ideas.join('; ')}.`);
    t.push(`Structure: ${facts.pawns}`);
    t.push(planHints(facts));
    const first = facts.threat ? `First deal with their threat of ${facts.threat.san}.` : planHints(facts);
    return { text: `${first} ${best.san} is a good start.`, more: t.join(' '), arrows, facts };
  }
  if (/eval|who is (better|winning)|score/.test(q)) {
    const w = verdictWords(facts.evalWhite, side);
    return { text: `${w[0].toUpperCase()}${w.slice(1)}. ${facts.material}`, more: `Stockfish at depth ${facts.depth}: ${facts.evalText}. ${verdictWords(facts.evalWhite, side)[0].toUpperCase() + verdictWords(facts.evalWhite, side).slice(1)}. ${facts.material}`, facts };
  }
  // Default: best move with reasons, told as a story
  const plain = level === 'beginner';
  const bestPv = (await engine.analyze(fen, { depth: 14 })).lines[0]?.pv ?? [best.uci];
  const st = settle(fen, bestPv);
  const story = narrate(fen, bestPv, side, Math.max(plain ? 3 : 5, st.plies));
  let t = `The best move is ${best.san}${plain ? '' : ` (${best.eval})`}. ${best.ideas.length ? cap(best.ideas[0]) + '. ' : ''}Here's how it could go:\n` +
    story.map((x, i) => `${i + 1}. ${x.text}`).join('\n') + `\nResult: ${lineResult(fen, bestPv, st)}; ${verdictWords(facts.evalWhite, side)}.`;
  const alts = facts.bestMoves.slice(1).map((b) => plain ? b.san : `${b.san} (${b.eval})`).join(', ');
  if (alts) t += `\nOther good moves: ${alts}.`;
  if (facts.threat) t += ` Your opponent threatens ${facts.threat.san}.`;
  if (facts.loosePieces.length) t += ` Loose pieces: ${facts.loosePieces.join('; ')}.`;
  return { text: `${best.san} is the best move. ${ideaShort(fen, best.uci, true)}`, more: t, arrows, facts };
}

function planHints(f: PositionFacts): string {
  if (f.phase === 'opening') return 'Bring out your pieces, castle and connect your rooks.';
  if (f.phase === 'endgame') return 'Use your king, and push your passed pawns with a rook behind them.';
  return 'Improve your least active piece and look for a pawn break.';
}

/** Finds a move written in the question ("Nf3", "e4", "Bxf7+", "e2e4"). */
export function extractMove(c: Chess, text: string): string | null {
  const legal = c.moves({ verbose: true });
  const tokens = text.replace(/[?!.,]/g, ' ').split(/\s+/).filter(Boolean);
  for (const t of tokens) {
    const clean = t.replace(/[+#]/g, '');
    const m = legal.find((x) => x.san.replace(/[+#]/g, '') === clean || x.lan === clean.toLowerCase());
    if (m && clean.length >= 2) return m.lan;
  }
  return null;
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
