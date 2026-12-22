// Chessboard: chessground for rendering, drag-and-drop and click-to-move;
// chess.js supplies the legal destinations, so only legal moves can be made.
import { ClassGlyph } from './ClassMark';
import type { MoveClass } from '../analysis/types';
import { useEffect, useRef, useState } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import type { DrawShape } from 'chessground/draw';
import { Chess, type Square } from 'chess.js';

export interface Arrow { from: string; to: string; color?: 'green' | 'red' | 'blue' | 'yellow' }
export interface BoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  /** Which side the user may move: a colour, 'both', or 'none' (view only). */
  movable?: 'white' | 'black' | 'both' | 'none';
  onMove?: (uci: string) => void;
  lastMove?: [string, string];
  arrows?: Arrow[];
  highlights?: Record<string, 'hl-good' | 'hl-bad' | 'hl-info'>;
  theme?: string;
  coords?: boolean;
  animation?: boolean;
  /** A label bubble in the top-right corner of a square (e.g. the move just played: "??", "!", "★"). */
  badge?: { square: string; cls: MoveClass; title?: string };
  /** Blindfold level: 1 ghost pieces, 2 only kings, 3 no pieces. */
  blind?: 0 | 1 | 2 | 3;
}

/** Where the letters and numbers go (set once from Settings). */
export const boardPrefs: { coords: 'inside' | 'outside' } = { coords: 'inside' };

const BRUSH: Record<string, string> = { green: 'green', red: 'red', blue: 'blue', yellow: 'yellow' };

export function legalDests(fen: string): Map<Key, Key[]> {
  const c = new Chess(fen);
  const d = new Map<Key, Key[]>();
  for (const m of c.moves({ verbose: true })) {
    const arr = d.get(m.from as Key) ?? [];
    arr.push(m.to as Key);
    d.set(m.from as Key, arr);
  }
  return d;
}

export function Board(p: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string; color: 'w' | 'b' } | null>(null);
  const onMoveRef = useRef(p.onMove);
  onMoveRef.current = p.onMove;
  const fenRef = useRef(p.fen);
  fenRef.current = p.fen;

  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, { coordinates: false, disableContextMenu: true, blockTouchScroll: true, addDimensionsCssVarsTo: el.current });
    return () => { api.current?.destroy(); api.current = null; };
  }, []);

  // Report the move. If the screen doesn't take it (a wrong answer, a candidate
  // you only name), the position stays the same: slide the piece back.
  const [refused, setRefused] = useState(0);
  const played = (uci: string) => {
    const before = fenRef.current;
    onMoveRef.current?.(uci);
    setTimeout(() => { if (fenRef.current === before) setRefused((n) => n + 1); }, 600);
  };

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const c = new Chess(p.fen);
    const turn = c.turn() === 'w' ? 'white' : 'black';
    const canMove = p.movable === 'both' || p.movable === turn;
    a.set({
      fen: p.fen,
      orientation: p.orientation ?? 'white',
      turnColor: turn,
      check: c.isCheck() ? turn : false,
      lastMove: p.lastMove as Key[] | undefined,
      coordinates: false, // drawn outside the board instead (easier to read)
      animation: { enabled: p.animation ?? true, duration: 180 },
      highlight: { lastMove: true, check: true, custom: new Map(Object.entries(p.highlights ?? {}) as [Key, string][]) },
      movable: {
        free: false,
        color: canMove ? turn : undefined,
        dests: canMove && !c.isGameOver() ? legalDests(p.fen) : new Map(),
        showDests: true,
        events: {
          after: (orig, dest) => {
            const cc = new Chess(fenRef.current);
            const piece = cc.get(orig as Square);
            if (piece?.type === 'p' && (dest[1] === '8' || dest[1] === '1')) {
              setPromo({ from: orig, to: dest, color: piece.color });
              return;
            }
            played(orig + dest);
          },
        },
      },
      premovable: { enabled: false },
      draggable: { enabled: true, showGhost: true },
      drawable: {
        enabled: true,
        autoShapes: (p.arrows ?? []).map((ar): DrawShape => ({ orig: ar.from as Key, dest: ar.to as Key, brush: BRUSH[ar.color ?? 'green'] })),
      },
    });
  }, [p.fen, p.orientation, p.movable, p.lastMove?.[0], p.lastMove?.[1], JSON.stringify(p.arrows), JSON.stringify(p.highlights), p.coords, p.animation, refused]);

  // chessground rounds the board down to whole squares; labels and badges follow it.
  const [fit, setFit] = useState(0);
  useEffect(() => {
    if (!el.current) return;
    const measure = () => { const d = window.devicePixelRatio || 1; setFit(Math.floor(((el.current?.clientWidth ?? 0) * d) / 8) * 8 / d); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el.current);
    return () => ro.disconnect();
  }, []);

  const choose = (piece: 'q' | 'r' | 'b' | 'n') => {
    if (!promo) return;
    const uci = promo.from + promo.to + piece;
    setPromo(null);
    played(uci);
  };
  const cancelPromo = () => { setPromo(null); setRefused((n) => n + 1); };

  const white = (p.orientation ?? 'white') === 'white';
  const files = white ? 'abcdefgh' : 'hgfedcba';
  const ranks = white ? '87654321' : '12345678';
  const showCoords = p.coords ?? true;
  const inside = showCoords && boardPrefs.coords === 'inside';
  const shell = (
    <div className={`board-shell theme-${p.theme ?? 'green'}${p.blind ? ` blind-${p.blind}` : ''}`}>
      <div ref={el} className="cg-wrap" />
      <div className="pointer-events-none absolute left-0 top-0 z-[3]" style={fit ? { width: fit, height: fit } : { inset: 0 }}>
      {inside && [...ranks].map((r, i) => <span key={r} className="coord-in" style={{ left: '.7%', top: `${i * 12.5 + 0.8}%`, color: i % 2 ? 'var(--coord-dark)' : 'var(--coord-light)' }}>{r}</span>)}
      {inside && [...files].map((f, i) => <span key={f} className="coord-in" style={{ right: `${(7 - i) * 12.5 + 0.7}%`, bottom: '.7%', color: i % 2 ? 'var(--coord-light)' : 'var(--coord-dark)' }}>{f}</span>)}
      {p.badge && (() => {
        const f = p.badge.square.charCodeAt(0) - 97, r = Number(p.badge.square[1]) - 1;
        const col = white ? f : 7 - f, row = white ? 7 - r : r;
        return (
          <div key={p.badge.square + p.badge.cls} className={`move-badge bg-cls-${p.badge.cls}`} title={p.badge.title}
            style={{ left: `${(col + 1) * 12.5}%`, top: `${row * 12.5}%` }}><ClassGlyph k={p.badge.cls} /></div>
        );
      })()}
      </div>
      {promo && (
        <div className="promo-overlay" onClick={cancelPromo} role="dialog" aria-label="Choose promotion piece">
          <div className="flex w-full justify-center" onClick={(e) => e.stopPropagation()}>
            {(['q', 'r', 'b', 'n'] as const).map((t) => (
              <button key={t} onClick={() => choose(t)} aria-label={{ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[t]}>
                <img src={`./pieces/${promo.color}${t}.svg`} alt="" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
  if (!showCoords || inside) return shell;
  // Rank numbers on the left, file letters underneath, outside the squares.
  return (
    <div className="board-coords grid grid-cols-[1.1rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_1.2rem]">
      <div className="grid grid-rows-8 pr-1">{[...ranks].map((r) => <span key={r} className="coord-label flex items-center justify-end">{r}</span>)}</div>
      {shell}
      <span />
      <div className="grid grid-cols-8 pt-0.5">{[...files].map((f) => <span key={f} className="coord-label text-center">{f}</span>)}</div>
    </div>
  );
}
