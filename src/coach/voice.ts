// The coach's voice in game review: one short, friendly comment per move in
// the Chess.com Game Review manner (verdict first, then the reason, then what
// was better), built only from the engine's analysis and detected patterns.
import type { MoveAnalysis } from '../analysis/types';
import type { Mood } from '../ui/Coach';
import { describeMove, settle, tradeWords } from './teach';
import { PIECE_NAME } from '../chess/util';
import { Chess, type Square } from 'chess.js';
import { lookupOpening } from '../openings/identify';
import { moveIdeas, planOf } from './positional';

/** Capitalise and end with a full stop, without touching a leading move like 'd4'. */
export function sentence(t: string) {
  const s = /^[a-h][1-8]/.test(t) ? t : t.replace(/^./, (x) => x.toUpperCase());
  return /[.!?]$/.test(s) ? s : s + '.';
}

export interface Comment { headline: string; body: string; better?: string; mood: Mood; tone: string }

const pick = <T,>(xs: T[], seed: number) => xs[Math.abs(seed) % xs.length];

/** Coach comment for move `m`, from the point of view of `user`. */
export function commentFor(m: MoveAnalysis, user: 'w' | 'b', maxLine = 6): Comment {
  const mine = m.color === user;
  const who = mine ? 'You' : 'Your opponent';
  const seed = m.ply * 7 + m.san.length;
  const san = m.san;
  const tag = m.tags[0];
  const motif = m.motifsBest.find((x) => x.kind !== 'check');
  const replyMotif = m.motifsReply.find((x) => x.kind !== 'check');
  const bestLine = m.bestLine.slice(0, maxLine);
  const better = m.bestUci !== m.uci ? `${m.bestSan} was ${m.cls === 'good' || m.cls === 'excellent' ? 'a little more precise' : 'the move'}${motif ? `: ${motif.text}` : ''}.` : undefined;
  const idea = (() => {
    const ideas = moveIdeas(m.fenBefore, m.uci);
    if (ideas.length) return sentence(ideas[0].text);
    return describeMove(m.fenBefore, m.uci, user);
  })();
  const loss = () => {
    if (replyMotif) return `It allows ${replyMotif.text}.`;
    if (tag) return tag.why;
    const st = m.replyLineUci.length ? settle(m.fenAfter, m.replyLineUci) : null;
    if (st && st.delta) return `After the best reply, ${tradeWords({ delta: -st.delta, lost: st.won, won: st.lost }).replace(/^you/, mine ? 'you' : 'they')}.`;
    return mine ? 'It lets your advantage slip.' : 'It gives you chances.';
  };
  switch (m.cls) {
    case 'brilliant': {
      const c = new Chess(m.fenBefore);
      const p = c.get(m.uci.slice(0, 2) as Square);
      return { headline: `${san} is brilliant!`, mood: 'excited', tone: 'brilliant',
        body: `${pick(['What a find.', 'A real sacrifice.', 'Bold and correct.'], seed)} ${who === 'You' ? 'You offer' : 'Your opponent offers'} the ${p ? PIECE_NAME[p.type] : 'piece'}, and it works: ${motif ? motif.text : 'the follow-up wins it back with interest'}.` };
    }
    case 'great': return { headline: `${san} is a great move!`, mood: 'happy', tone: 'great', body: `${mine ? 'The only move that keeps your position together' : 'Your opponent found the only good move'}: everything else was much worse. ${idea}` };
    case 'best': {
      // For good moves, say where the game is heading: the engine's plan in plain words.
      const plan = m.phase !== 'opening' && m.bestLineUci.length >= 3 ? planOf(m.fenBefore, m.bestLineUci.slice(0, Math.max(3, Math.min(maxLine, 6)))) : null;
      return { headline: `${san} is best.`, mood: mine ? 'happy' : 'neutral', tone: 'best', body: plan && !idea.includes(plan.text) ? `${idea} ${plan.text}` : idea };
    }
    case 'excellent': return { headline: `${san} is excellent.`, mood: 'happy', tone: 'excellent', body: `${idea}${better ? ` ${better}` : ''}` };
    case 'good': return { headline: `${san} is good.`, mood: 'neutral', tone: 'good', body: `${idea} ${better ?? ''}`.trim(), better };
    case 'book': {
      const o = lookupOpening(m.fenAfter);
      return { headline: `${san} is a book move.`, mood: 'neutral', tone: 'book', body: o ? `This is the ${o.name} (${o.eco}).` : 'Known opening theory.' };
    }
    case 'forced': return { headline: `${san} is forced.`, mood: 'neutral', tone: 'forced', body: 'The only legal move.' };
    case 'inaccuracy': return { headline: `${san} is an inaccuracy.`, mood: 'thinking', tone: 'inaccuracy', body: `${loss()} ${better ?? ''}`.trim(), better };
    case 'mistake': return { headline: `${san} is a mistake.`, mood: 'concerned', tone: 'mistake', body: `${loss()} ${better ?? ''}`.trim(), better };
    case 'miss': return { headline: mine ? `You missed a win with ${m.bestSan}.` : `Your opponent missed ${m.bestSan}.`, mood: 'concerned', tone: 'miss',
      body: `${mine ? 'Your opponent had just slipped' : 'You had just slipped'}, and ${m.bestSan} would have punished it${motif ? `: ${motif.text}` : ''}. Line: ${bestLine.join(' ')}.` };
    case 'blunder': return { headline: `${san} is a blunder.`, mood: 'concerned', tone: 'blunder', body: `${loss()} ${better ?? ''}`.trim(), better };
  }
  return { headline: san, body: '', mood: 'neutral', tone: 'good' };
}

/** One-paragraph game summary, the way a coach opens a review. */
export function gameSummary(opts: { won: boolean | null; acc: number; oppAcc: number; rating: number; blunders: number; misses: number; brilliant: number; great: number; worstPhase?: string; opening?: string }): { text: string; mood: Mood } {
  const { won, acc, oppAcc, rating, blunders, misses, brilliant, great, worstPhase, opening } = opts;
  const parts: string[] = [];
  if (won === true) parts.push(acc >= oppAcc ? 'Nice win. You outplayed your opponent.' : 'A win, though your opponent played more accurately: they gave you chances.');
  else if (won === false) parts.push(acc > oppAcc ? 'A tough loss: you played more accurately overall, but one or two moments decided it.' : 'A loss, but a useful one: the key moments below are exactly what to train.');
  else parts.push('A hard-fought game.');
  parts.push(`You played at about a ${rating} level (${acc.toFixed(0)}% accuracy).`);
  if (brilliant || great) parts.push(`${brilliant ? `${brilliant} brilliant` : ''}${brilliant && great ? ' and ' : ''}${great ? `${great} great` : ''} move${brilliant + great === 1 ? '' : 's'}!`);
  if (blunders) parts.push(`${blunders} blunder${blunders === 1 ? '' : 's'} to fix${misses ? ` and ${misses} missed win${misses === 1 ? '' : 's'}` : ''}.`);
  else if (misses) parts.push(`No blunders, but ${misses} missed win${misses === 1 ? '' : 's'}.`);
  if (worstPhase) parts.push(`Your ${worstPhase} needs the most attention.`);
  if (opening) parts.push(`Opening: ${opening}.`);
  return { text: parts.join(' '), mood: won ? (blunders ? 'happy' : 'cool') : blunders >= 2 ? 'concerned' : 'thinking' };
}
