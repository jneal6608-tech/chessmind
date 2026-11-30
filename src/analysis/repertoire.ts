// Your own repertoire, built from your games: a move tree per colour with
// your score, how you leave the opening, and the exact spots where you go
// wrong or keep playing different moves (the holes to fix first).
import type { GameRecord } from './types';
import { scoreFor } from './strength';
import { START_FEN } from '../chess/util';
import { lookupOpening } from '../openings/identify';

export interface TreeNode {
  /** SAN moves from the start to this node. */
  path: string[];
  uciPath: string[];
  fen: string;
  games: number;
  score: number; // average 0..1
  /** Your move here (when it is your turn): how often each move was played and how good it was. */
  yourMoves: Record<string, { n: number; loss: number; best: string }>;
  children: TreeNode[];
  name?: string;
  gameIds: string[];
}
export interface Hole {
  kind: 'mistake' | 'inconsistent' | 'bad_score';
  path: string[];
  uciPath: string[];
  fen: string;
  color: 'w' | 'b';
  text: string;
  /** The move to learn (SAN) when known. */
  fix?: string;
  games: number;
  weight: number;
}

const MAX_PLY = 16;
const MIN_GAMES = 2;

export function buildTree(gamesIn: GameRecord[], color: 'w' | 'b'): TreeNode {
  const root: TreeNode = { path: [], uciPath: [], fen: START_FEN, games: 0, score: 0, yourMoves: {}, children: [], gameIds: [] };
  for (const g of gamesIn) {
    if (g.userColor !== color || (g.startFen && g.startFen !== START_FEN)) continue;
    const s = scoreFor(g) ?? 0.5;
    let node = root;
    node.games++; node.score += s; node.gameIds.push(g.id);
    for (let i = 0; i < Math.min(MAX_PLY, g.moves.length); i++) {
      const san = g.sans[i];
      const mine = (i % 2 === 0) === (color === 'w');
      const ma = g.analysis?.moves[i];
      if (mine) {
        const ym = node.yourMoves[san] ??= { n: 0, loss: 0, best: ma?.bestSan ?? '' };
        ym.n++; ym.loss += ma?.winLoss ?? 0;
        if (ma && ma.winLoss >= 5) ym.best = ma.bestSan;
      }
      let child = node.children.find((c) => c.path[c.path.length - 1] === san);
      if (!child) {
        const fen = ma?.fenAfter ?? '';
        child = { path: [...node.path, san], uciPath: [...node.uciPath, g.moves[i]], fen, games: 0, score: 0, yourMoves: {}, children: [], gameIds: [], name: fen ? lookupOpening(fen)?.name : undefined };
        node.children.push(child);
      }
      if (!child.fen && ma) child.fen = ma.fenAfter;
      child.games++; child.score += s; child.gameIds.push(g.id);
      node = child;
    }
  }
  const finish = (n: TreeNode) => { n.score = n.games ? n.score / n.games : 0; n.children.sort((a, b) => b.games - a.games); n.children.forEach(finish); };
  finish(root);
  return root;
}

/** The spots in your repertoire to fix first. */
export function findHoles(tree: TreeNode, color: 'w' | 'b', overallScore: number): Hole[] {
  const out: Hole[] = [];
  const walk = (n: TreeNode) => {
    if (n.games < MIN_GAMES) return;
    const ply = n.path.length;
    const myTurn = (ply % 2 === 0) === (color === 'w');
    const line = n.path.length ? n.path.join(' ') : 'the first move';
    if (myTurn) {
      const ms = Object.entries(n.yourMoves);
      const errs = ms.filter(([, v]) => v.loss / v.n >= 5 && v.n >= 1);
      for (const [san, v] of errs) {
        out.push({ kind: 'mistake', path: n.path, uciPath: n.uciPath, fen: n.fen, color, games: v.n, fix: v.best, weight: (v.loss / v.n) * v.n,
          text: `After ${line} you played ${san} ${v.n} time${v.n === 1 ? '' : 's'}, losing ${(v.loss / v.n).toFixed(0)}% of your chances on average. Learn ${v.best || 'the main move'} here.` });
      }
      if (ms.length >= 3 && n.games >= 4 && ply >= 3) {
        out.push({ kind: 'inconsistent', path: n.path, uciPath: n.uciPath, fen: n.fen, color, games: n.games, weight: ms.length * 1.5,
          text: `After ${line} you have played ${ms.length} different moves (${ms.map(([s, v]) => `${s} ×${v.n}`).join(', ')}). Pick one and learn its plan.` });
      }
    }
    if (n.games >= 3 && ply >= 2 && n.score <= overallScore - 0.2) {
      out.push({ kind: 'bad_score', path: n.path, uciPath: n.uciPath, fen: n.fen, color, games: n.games, weight: (overallScore - n.score) * n.games * 4,
        text: `After ${line}${n.name ? ` (${n.name})` : ''} you score ${Math.round(n.score * 100)}% in ${n.games} games (overall ${Math.round(overallScore * 100)}%).` });
    }
    n.children.forEach(walk);
  };
  walk(tree);
  // Keep the deepest version of a bad-score line (its parent is usually just the same games).
  return out.sort((a, b) => b.weight - a.weight).filter((h, i, arr) => !(h.kind === 'bad_score' && arr.some((o, j) => j !== i && o.kind === 'bad_score' && o.path.length > h.path.length && o.path.slice(0, h.path.length).join() === h.path.join() && o.games >= h.games * 0.7))).slice(0, 12);
}
