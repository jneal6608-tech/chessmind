// A light board drawn with plain squares: for drills where you tap squares
// (vision, knight routes, board memory) and for heatmaps. No dragging.
import { Chess, type Square } from 'chess.js';
import { useMemo } from 'react';

export interface MiniBoardProps {
  fen?: string;
  orientation?: 'white' | 'black';
  onSquare?: (sq: Square) => void;
  /** Overlay colours per square (any CSS colour). */
  overlay?: Record<string, string>;
  /** Small text per square (e.g. ratings in a heatmap, step numbers). */
  labels?: Record<string, string>;
  hidePieces?: boolean;
  theme?: string;
  className?: string;
  coords?: boolean;
}
export function MiniBoard({ fen, orientation = 'white', onSquare, overlay = {}, labels = {}, hidePieces, theme = 'walnut', className = '', coords = true }: MiniBoardProps) {
  const board = useMemo(() => (fen ? new Chess(fen).board() : null), [fen]);
  const files = orientation === 'white' ? 'abcdefgh' : 'hgfedcba';
  const ranks = orientation === 'white' ? '87654321' : '12345678';
  const cells = [];
  for (const r of ranks) for (const f of files) {
    const sq = (f + r) as Square;
    const fi = f.charCodeAt(0) - 97, ri = Number(r) - 1;
    const p = board?.[7 - ri][fi];
    const light = (fi + ri) % 2 === 1;
    cells.push(
      <div key={sq} className={`sq ${light ? 'l' : 'd'}`} onClick={() => onSquare?.(sq)} role={onSquare ? 'button' : undefined} aria-label={sq}>
        {overlay[sq] && <span className="ov" style={{ background: overlay[sq] }} />}
        {p && !hidePieces && <img src={`./pieces/${p.color}${p.type}.svg`} alt="" />}
        {labels[sq] && <span className="lab" style={{ color: overlay[sq] ? '#fff' : undefined, textShadow: overlay[sq] ? '0 1px 2px rgba(0,0,0,.7)' : undefined }}>{labels[sq]}</span>}
      </div>,
    );
  }
  const grid = <div className={`mini-board theme-${theme} ${onSquare ? 'clickable' : ''} ${className}`}>{cells}</div>;
  if (!coords) return grid;
  return (
    <div className="grid grid-cols-[1rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_1.1rem]">
      <div className="grid grid-rows-8 pr-1">{[...ranks].map((r) => <span key={r} className="coord-label flex items-center justify-end !text-[11px]">{r}</span>)}</div>
      {grid}
      <span />
      <div className="grid grid-cols-8 pt-0.5">{[...files].map((f) => <span key={f} className="coord-label text-center !text-[11px]">{f}</span>)}</div>
    </div>
  );
}
