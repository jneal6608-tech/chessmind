// Endgame type of a position, specific enough to coach on ("rook + pawn vs
// rook", "opposite-coloured bishops", "rook vs bishop") and grouped into a
// family for the overview.
import { Chess, type Square } from 'chess.js';
import { pieces, material } from '../chess/util';

export interface EndgameKind { id: string; label: string; family: string }

const FAMILY_LABEL: Record<string, string> = {
  pawn: 'Pawn endgames', rook: 'Rook endgames', minor: 'Minor-piece endgames', queen: 'Queen endgames', mixed: 'Mixed-piece endgames', mates: 'Basic mates',
};
export const familyLabel = (f: string) => FAMILY_LABEL[f] ?? f;

const sqColor = (s: Square) => ((s.charCodeAt(0) - 97 + Number(s[1])) % 2 === 0 ? 'light' : 'dark');

/** Specific endgame type, or null when the position is not an endgame. */
export function endgameKind(fen: string): EndgameKind | null {
  const c = new Chess(fen);
  const m = material(c);
  if (m.wNonPawn + m.bNonPawn > 16) return null;
  const side = (col: 'w' | 'b') => {
    const ps = pieces(c, col).filter((p) => p.type !== 'k');
    const count = (t: string) => ps.filter((p) => p.type === t).length;
    return { ps, q: count('q'), r: count('r'), b: count('b'), n: count('n'), p: count('p'), bishops: ps.filter((p) => p.type === 'b').map((p) => sqColor(p.square)) };
  };
  const w = side('w'), b = side('b');
  const pieceSig = (s: ReturnType<typeof side>) => 'Q'.repeat(s.q) + 'R'.repeat(s.r) + 'B'.repeat(s.b) + 'N'.repeat(s.n);
  const sw = pieceSig(w), sb = pieceSig(b);
  const pawns = w.p + b.p;
  const k = (id: string, label: string, family: string): EndgameKind => ({ id, label, family });
  // Basic mates: one side has nothing at all.
  if ((!sw && !w.p) || (!sb && !b.p)) {
    const strong = !sw && !w.p ? sb : sw;
    const sp = !sw && !w.p ? b.p : w.p;
    if (!strong && sp === 1) return k('kp_k', 'King + pawn vs king', 'pawn');
    if (!strong) return k('pawns_vs_king', 'Pawns vs bare king', 'pawn');
    if (strong === 'Q' && !sp) return k('mate_q', 'Queen mate', 'mates');
    if (strong === 'R' && !sp) return k('mate_r', 'Rook mate', 'mates');
    if (strong === 'BB' && !sp) return k('mate_bb', 'Two-bishop mate', 'mates');
    if (strong === 'BN' && !sp) return k('mate_bn', 'Bishop + knight mate', 'mates');
    return k('vs_bare_king', 'Winning vs a bare king', 'mates');
  }
  const pair = [sw, sb].sort((x, y) => y.length - x.length || x.localeCompare(y)).join(' vs ');
  if (!sw && !sb) return k('pawn', 'King and pawn endgame', 'pawn');
  if (sw === 'R' && sb === 'R') {
    if (pawns === 1) return k('r_p_r', 'Rook + pawn vs rook (Lucena/Philidor)', 'rook');
    if (Math.abs(w.p - b.p) >= 1) return k('r_r_up', 'Rook endgame, a pawn up or down', 'rook');
    return k('r_r', 'Rook endgame, equal pawns', 'rook');
  }
  if (sw === 'RR' && sb === 'RR') return k('rr_rr', 'Double-rook endgame', 'rook');
  if (sw === 'Q' && sb === 'Q') return k('q_q', 'Queen endgame', 'queen');
  if (pair === 'Q vs R') return k('q_r', 'Queen vs rook', 'queen');
  if (/^Q/.test(sw) !== /^Q/.test(sb)) return k('q_vs_pieces', 'Queen vs other pieces', 'queen');
  if (sw === 'B' && sb === 'B') return w.bishops[0] === b.bishops[0] ? k('b_b', 'Same-coloured bishops', 'minor') : k('b_b_opp', 'Opposite-coloured bishops', 'minor');
  if (sw === 'N' && sb === 'N') return k('n_n', 'Knight endgame', 'minor');
  if (pair === 'B vs N') return k('b_n', 'Bishop vs knight', 'minor');
  if ((sw === 'B' || sw === 'N') && !sb) return k('minor_vs_pawns', 'Minor piece vs pawns', 'minor');
  if ((sb === 'B' || sb === 'N') && !sw) return k('minor_vs_pawns', 'Minor piece vs pawns', 'minor');
  if (pair === 'R vs B' || pair === 'R vs N') return k('r_minor', 'Rook vs minor piece', 'mixed');
  if (pair === 'RB vs R' || pair === 'RN vs R') return k('r_minor_r', 'Rook + minor vs rook', 'mixed');
  if (/^R[BN]$/.test(sw) && /^R[BN]$/.test(sb)) return k('r_minor_both', 'Rook + minor vs rook + minor', 'mixed');
  if ((sw === 'R' && !sb) || (sb === 'R' && !sw)) return k('r_vs_pawns', 'Rook vs pawns', 'rook');
  if (!/[QR]/.test(sw + sb)) return k('minors', 'Several minor pieces', 'minor');
  return k('mixed', 'Mixed pieces', 'mixed');
}
