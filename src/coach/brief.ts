// The coach's short voice: a verdict and one plain reason, never a lecture.
// Every fact comes from the board or the stored engine lines. Texts are written
// to the player who moves ("your king"); flipPov turns them round when the
// opponent moved. The longer explanations live behind "More" on each screen.
import { Chess, type Color, type Square } from 'chess.js';
import type { MoveAnalysis } from '../analysis/types';
import type { Mood } from '../ui/Coach';
import { PIECE_NAME, VAL, opp, seeMove, tryMove } from '../chess/util';
import { moveGain } from '../chess/tactics';
import { detectMotifs } from '../chess/motifs';
import { settle } from './teach';
import { moveIdeas, biggestThreat } from './positional';
import { lookupOpening } from '../openings/identify';

export interface Comment { headline: string; body: string; mood: Mood; tone: string }

const FLIP: Record<string, string> = { your: 'their', their: 'your', you: 'they', they: 'you', yours: 'theirs', theirs: 'yours', them: 'you' };
/** Turn a sentence written to the mover into one about the opponent. (Never write "you" as an object.) */
export function flipPov(t: string): string {
  return t.replace(/\b(your|their|you|they|yours|theirs|them)\b/gi, (w) => { const f = FLIP[w.toLowerCase()]; return w[0] === w[0].toUpperCase() ? f[0].toUpperCase() + f.slice(1) : f; });
}
const ORDER = ['mate', 'back_rank_mate', 'fork', 'skewer', 'promotion', 'capture_hanging', 'winning_capture', 'discovered', 'pin'];
const mainMotif = (fen: string, uci: string) => { const ms = detectMotifs(fen, uci); return ORDER.map((k) => ms.find((m) => m.kind === k)).find(Boolean); };
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** The tactic a move carries out, as the end of a sentence: "forks their king and rook". Null for a quiet move. */
export function tactic(fen: string, uci: string, me: Color): string | null {
  return tacticText(fen, uci, me)?.replace(/wins a (free )?queen/, 'wins the queen') ?? null;
}
function tacticText(fen: string, uci: string, me: Color): string | null {
  const m = mainMotif(fen, uci);
  if (!m) return null;
  const before = new Chess(fen), after = new Chess(fen);
  const mv = tryMove(after, uci)!;
  const victim = mv.color === me ? 'their' : 'your';
  const nameAt = (s: string) => PIECE_NAME[after.get(s as Square)!.type];
  switch (m.kind) {
    case 'mate': case 'back_rank_mate': return 'is checkmate';
    case 'promotion': return `makes a new ${PIECE_NAME[mv.promotion ?? 'q']}`;
    case 'capture_hanging': return `wins a free ${PIECE_NAME[mv.captured!]}`;
    case 'winning_capture': {
      const g = Math.round(moveGain(fen, uci)), v = VAL[mv.captured!];
      return g >= v ? `wins a ${PIECE_NAME[mv.captured!]}` : g === v - VAL[mv.piece] ? `wins a ${PIECE_NAME[mv.captured!]} for a ${PIECE_NAME[mv.piece]}` : g === 1 ? 'wins a pawn' : 'wins material';
    }
    case 'fork': {
      const names = m.squares.slice(1).map(nameAt).sort((a, b) => (a === 'king' ? -1 : b === 'king' ? 1 : 0));
      return names.length === 2 && names[0] === names[1] ? `attacks both ${names[0]}s` : `forks ${victim} ${list([...new Set(names)])}`;
    }
    case 'skewer': return `attacks ${victim} ${nameAt(m.squares[1])} with the ${nameAt(m.squares[2])} behind it`;
    case 'pin': return `pins ${victim} ${nameAt(m.squares[1])} to the ${nameAt(m.squares[2])}`;
    case 'discovered': { const p = before.get(m.squares[2])?.type; return p === 'k' ? 'gives a discovered check' : `opens an attack on ${victim} ${p ? PIECE_NAME[p] : 'piece'}`; }
  }
  return null;
}
/** The same chance as a noun, without naming the move: "a free knight", "a fork". */
export function missed(fen: string, uci: string): string | null {
  const m = mainMotif(fen, uci);
  if (!m) return null;
  const cap = new Chess(fen).get(uci.slice(2, 4) as Square);
  switch (m.kind) {
    case 'mate': case 'back_rank_mate': return 'a checkmate';
    case 'promotion': return 'a new queen';
    case 'capture_hanging': return `a free ${PIECE_NAME[cap?.type ?? 'p']}`;
    case 'winning_capture': return `a chance to win a ${PIECE_NAME[cap?.type ?? 'p']}`;
    case 'fork': return 'a fork';
    case 'skewer': return 'a skewer';
    case 'pin': return 'a strong pin';
    case 'discovered': return 'a discovered attack';
  }
  return null;
}
const PIECES: [string, string][] = [['q', 'queen'], ['r', 'rook'], ['b', 'bishop'], ['n', 'knight'], ['p', 'pawn']];
const some = (ps: string[]) => list(PIECES.flatMap(([t, n]) => { const k = ps.filter((x) => x === t).length; return k ? [k === 1 ? (t === 'q' ? 'the queen' : `a ${n}`) : `${['', '', 'two', 'three', 'four'][k] ?? k} ${n}s`] : []; }));
/** How the captures of a line end for the side to move: "wins a knight", "loses a rook for a pawn", "trades evenly". */
export function outcome(fen: string, line: string[]): { delta: number; text: string } {
  const st = settle(fen, line);
  const won = [...st.won], lost = [...st.lost];
  for (const t of [...lost]) { const j = won.indexOf(t); if (j >= 0) { won.splice(j, 1); lost.splice(lost.indexOf(t), 1); } }
  const d = Math.round(st.delta);
  const text = d > 0 ? `wins ${some(won) || 'material'}${lost.length ? ` for ${some(lost)}` : ''}`
    : d < 0 ? `loses ${some(lost) || 'material'}${won.length ? ` for ${some(won)}` : ''}` : st.won.length || st.lost.length ? 'trades evenly' : 'wins nothing';
  return { delta: d, text };
}

/** What a puzzle's answer does, in one sentence: "Nf6+ forks their king and rook." */
export function answerWords(fen: string, line: string[]): string {
  const c = new Chess(fen), mv = line[0] ? tryMove(c, line[0]) : null;
  if (!mv) return '';
  const t = tactic(fen, line[0], mv.color);
  if (t === 'is checkmate') return `${mv.san} ${t}.`;
  for (const u of line.slice(1)) if (!tryMove(c, u)) break;
  if (c.isCheckmate()) return `${mv.san} leads to checkmate.`;
  if (t) return `${mv.san} ${t}.`;
  const o = outcome(fen, line);
  return o.delta > 0 ? `${mv.san} ${o.text}.` : `${mv.san} is the move. ${ideaShort(fen, line[0], true)}`;
}

export const IDEA: Record<string, (piece: string) => string> = {
  castle: () => 'Your king is safe and your rook joins the game.',
  develop: () => 'This brings a new piece into the game.',
  outpost: (p) => `No pawn can ever chase this ${p} away.`,
  open_file: () => 'Your rook gets an open line to work on.',
  seventh: () => 'Your rook attacks their pawns from the side.',
  activate: (p) => `Your ${p} does much more from here.`,
  trade_bad_bishop: () => 'You swap your worst bishop for a better piece.',
  break: () => 'This challenges their pawns and opens lines for your pieces.',
  space: () => 'This gains space, so their pieces have less room.',
  passer: () => 'This makes a passed pawn that no pawn can stop.',
  weakens_king: () => 'This loosens the pawns around your king.',
  bishop_pair: () => 'This breaks up their pair of bishops.',
  king_attack: () => 'This brings another piece toward their king.',
};
const QUIET = 'A quiet move that keeps everything solid.';
/** What a move is for, in one sentence of at most 14 words. `mine`: you played it. */
export function ideaShort(fen: string, uci: string, mine: boolean): string {
  const before = new Chess(fen), c = new Chess(fen);
  const mv = tryMove(c, uci);
  if (!mv) return '';
  const say = (t: string) => (mine ? t : flipPov(t));
  const t = tactic(fen, uci, mv.color);
  if (t) return say(t === 'is checkmate' ? 'This is checkmate.' : `This ${t}.`);
  const p = PIECE_NAME[mv.piece];
  const gain = mv.captured ? seeMove(fen, uci) : 0;
  if (mv.captured && gain < 0) return say(`This gives up the ${p}.`);
  const ideas = moveIdeas(fen, uci);
  const x = ideas.find((i) => i.weight > 0);
  const them = opp(mv.color);
  if (x?.key === 'stops_threat') { const th = biggestThreat(fen, them); if (th) return say(`This stops their threat of ${th.san}.`); }
  if (x?.key === 'threat' && !c.isGameOver()) { const th = biggestThreat(c.fen(), mv.color); if (th) return say(`This threatens ${th.san}.`); }
  if (mv.captured) {
    const q = PIECE_NAME[mv.captured];
    return say(!before.attackers(mv.to, them).length ? `This takes a ${q} for free.` : q === p ? `This trades ${p}s.` : `This trades your ${p} for a ${q}.`);
  }
  // A pawn step inside your own half is about the centre, not about space.
  if (x?.key === 'space' && centreStep(mv.color, mv.to)) return say('This fights for the centre.');
  if (x && IDEA[x.key]) return say(IDEA[x.key](p));
  if (c.isCheck()) return say('This check makes them respond.');
  if (mv.piece === 'p' && /[cdef]/.test(mv.to[0]) && /[3456]/.test(mv.to[1])) return say('This fights for the centre.');
  const mid = (s: string) => Math.max(Math.abs(s.charCodeAt(0) - 100.5), Math.abs(Number(s[1]) - 4.5));
  if (mv.piece === 'k' && mid(mv.to) < mid(mv.from)) return say('Your king gets closer to the action.');
  if (ideas.find((i) => i.key === 'weakens_king')) return say(IDEA.weakens_king(p));
  return QUIET;
}

/** What the better move was for, said without naming it. */
/** A c-f pawn step that stays in your own half: about the centre, not about space. */
export const centreStep = (color: string, to: string) => /[cdef]/.test(to[0]) && (color === 'w' ? to[1] <= '4' : to[1] >= '5');

export const INSTEAD: Record<string, string> = {
  stops_threat: 'This leaves their threat on the board.', castle: 'Getting your king safe was more important.', develop: 'Bringing out a new piece was more useful.',
  outpost: 'One of your pieces had a much stronger square.', open_file: 'Your rook had an open line to use.', seventh: 'Your rook could have reached their pawns.',
  activate: 'One of your pieces had a much better square.', trade_bad_bishop: 'You could have swapped off your worst bishop.', break: 'It was time to challenge their pawns.',
  space: 'You could have gained more space.', passer: 'You could have made a passed pawn.', bishop_pair: 'You could have broken up their pair of bishops.',
  king_attack: 'You could have brought more pieces toward their king.', threat: 'You could have made a threat of your own.',
};
const TAG: Record<string, string> = {
  king_safety: 'This leaves your king less safe.', early_queen: 'Your queen is out too early and can be chased.', opening_development: 'Your other pieces are still waiting at home.',
  center_control: 'The centre was more important here.', pawn_structure: 'This leaves you with weak pawns.', piece_placement: 'A knight on the edge controls very little.',
  king_activity: 'Your king was needed in the middle.', opposition: 'The exact square of your king decides this ending.', promotion_technique: 'Your passed pawn needed to move.',
  bad_exchange: 'This trade helps them more.',
};
/** Why a move is not good, in one sentence, to the player who made it. */
function trouble(m: MoveAnalysis): string {
  const sign = m.color === 'w' ? 1 : -1;
  const now = m.evalAfter * sign, was = m.evalBefore * sign;
  if (now <= -9000) return was <= -9000 ? 'This lets their checkmate come faster.' : 'This allows a forced checkmate.';
  const reply = m.replyLineUci[0], replySan = m.replyLine[0];
  const chance = m.bestUci && m.bestUci !== m.uci ? missed(m.fenBefore, m.bestUci) : null;
  if (reply && replySan) {
    const t = tactic(m.fenAfter, reply, m.color);
    const real = t && moveGain(m.fenAfter, reply) >= 1;
    const back = m.uci.slice(2, 4) === reply.slice(2, 4) && new Chess(m.fenBefore).get(m.uci.slice(2, 4) as Square); // they take back: count both captures
    if (real && !back) return `Now ${replySan} ${t}.`;
    const out = outcome(m.fenBefore, [m.uci, ...m.replyLineUci]);
    if (out.delta < 0) return chance && chance.length < 16 ? `This ${out.text} and misses ${chance}.` : `This ${out.text}.`;
  }
  if (was >= 9000) return 'You had a forced checkmate here.';
  if (chance) return `This misses ${chance}.`;
  const best = m.bestLineUci.length ? outcome(m.fenBefore, m.bestLineUci) : null;
  if (best && best.delta > 0) return `There was a way to ${best.text.replace(/^wins/, 'win')}.`;
  for (const t of m.tags) if (TAG[t.key] && (t.key !== 'piece_placement' || /^N[^x]?[ah]\d/.test(m.san))) return TAG[t.key];
  const mine = new Set(moveIdeas(m.fenBefore, m.uci).map((x) => x.key));
  if (mine.has('weakens_king')) return IDEA.weakens_king('pawn');
  const rest = was >= 100 ? 'gives away some of your lead' : was > -100 ? 'gives them the better game' : 'makes a hard position harder';
  if (m.cls !== 'inaccuracy' && replySan) return `This ${rest} after ${replySan}.`;
  const other = m.bestUci ? moveIdeas(m.fenBefore, m.bestUci).find((x) => x.weight > 0 && !mine.has(x.key) && INSTEAD[x.key]) : undefined;
  if (other) return other.key === 'space' && centreStep(m.fenBefore.split(' ')[1], m.bestUci!.slice(2, 4)) ? 'You could have fought for the centre.' : INSTEAD[other.key];
  return `This ${rest}.`;
}

/** The coach's comment on a move of a reviewed game: verdict, then one reason. At most 22 words. */
export function briefMove(m: MoveAnalysis, user: Color): Comment {
  const mine = m.color === user;
  const say = (t: string) => (mine ? t : flipPov(t));
  const idea = () => ideaShort(m.fenBefore, m.uci, mine);
  const out = (headline: string, body: string, mood: Mood): Comment => ({ headline, body, mood, tone: m.cls });
  switch (m.cls) {
    case 'brilliant': { const p = new Chess(m.fenBefore).get(m.uci.slice(0, 2) as Square); return out(`${m.san} is brilliant!`, say(`You offer the ${p ? PIECE_NAME[p.type] : 'piece'}, and it works.`), 'excited'); }
    case 'great': return out(`${m.san} is a great move!`, `The only good move here. ${idea()}`, 'happy');
    case 'best': return out(`${m.san} is best.`, idea(), mine ? 'happy' : 'neutral');
    case 'excellent': return out(`${m.san} is excellent.`, idea(), 'happy');
    case 'good': return out(`${m.san} is good.`, m.bestUci !== m.uci && m.winLoss >= 2 ? (idea() === QUIET ? 'A solid move, but there is a better move.' : `${idea()} But there is a better move.`) : idea(), 'neutral');
    case 'book': { const o = lookupOpening(m.fenAfter); return out(`${m.san} is a book move.`, o ? `This is the ${o.name.split(',')[0]}.` : 'Known opening theory.', 'neutral'); }
    case 'forced': return out(`${m.san} is forced.`, 'It is the only legal move.', 'neutral');
    case 'miss': return out(`${m.san} is a miss.`, say(trouble(m)), 'concerned');
    default: return out(`${m.san} is ${m.cls === 'inaccuracy' ? 'an' : 'a'} ${m.cls}.`, say(trouble(m)), m.cls === 'inaccuracy' ? 'thinking' : 'concerned');
  }
}

/** How a review opens: how it went, and the one thing to look at. */
export function gameSummary(o: { won: boolean | null; acc: number; oppAcc: number; rating: number; blunders: number; misses: number; brilliant: number; great: number; worstPhase?: string; opening?: string }): { text: string; mood: Mood } {
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`;
  const first = o.won === true ? (o.acc >= o.oppAcc ? 'Nice win!' : 'You won, but they gave you chances.')
    : o.won === false ? (o.acc > o.oppAcc ? 'Tough loss. You played better, but one moment decided it.' : 'You lost this one. Let\'s learn from it.') : 'A hard-fought draw.';
  const next = o.blunders ? o.blunders === 1 ? 'One blunder is worth a look.' : `Let's look at your ${n(o.blunders, 'blunder')}.` : o.misses ? `You missed ${o.misses === 1 ? 'one big chance' : `${o.misses} big chances`}.`
    : o.brilliant ? 'You found a brilliant move!' : o.worstPhase ? `Your ${o.worstPhase} needs the most work.` : o.great ? `You found ${n(o.great, 'great move')}.` : 'Very clean play.';
  return { text: `${first} ${next}`, mood: o.won ? (o.blunders ? 'happy' : 'cool') : o.blunders >= 2 ? 'concerned' : 'thinking' };
}
