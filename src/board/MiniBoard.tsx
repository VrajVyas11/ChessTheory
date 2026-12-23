import { memo } from 'react';
import type { Color, Shapes, Square } from '@/domain/types';
import { PIECE_BITMAP } from './bitmaps';
import { parsePlacement, toXY } from './position';
import { Arrows, Marks, NO_SHAPES } from './ShapeLayer';
import s from './Board.module.css';

export interface MiniBoardProps {
  fen: string;
  orientation?: Color;
  shapes?: Shapes;
  lastMove?: { from: Square; to: Square } | null;
  label?: string;
}

/** The 32 dark squares as one path. */
const DARK = Array.from({ length: 32 }, (_, i) => `M${(i % 4) * 2 + ((i >> 2) % 2 ? 0 : 1)} ${i >> 2}h1v1h-1z`).join('');

/** The board, and the pieces, as markup. Lists show many pictures of up to 32 pieces: written in one go they cost far less than as elements. */
function squares(orientation: Color, lastMove: MiniBoardProps['lastMove']): string {
  let markup = `<rect class="${s.miniLight}" width="8" height="8"/><path class="${s.miniDark}" d="${DARK}" shape-rendering="crispEdges"/>`;
  for (const sq of lastMove ? [lastMove.from, lastMove.to] : []) {
    const { x, y } = toXY(sq, orientation);
    markup += `<rect class="${(x + y) % 2 ? s.miniLastDark : s.miniLastLight}" x="${x}" y="${y}" width="1" height="1" shape-rendering="crispEdges"/>`;
  }
  return markup;
}
function pieces(fen: string, orientation: Color): string {
  let markup = '';
  for (const [sq, code] of parsePlacement(fen)) {
    const { x, y } = toXY(sq, orientation);
    markup += `<image href="${PIECE_BITMAP[code]}" x="${x}" y="${y}" width="1" height="1"/>`;
  }
  return markup;
}

/** A still picture of a position: one SVG with no state, effects or handlers. */
export const MiniBoard = memo(function MiniBoard({ fen, orientation = 'white', shapes = NO_SHAPES, lastMove, label = 'Chess position' }: MiniBoardProps) {
  const marked = shapes.marks.length > 0;
  return (
    <svg className={s.mini} viewBox="0 0 8 8" role="img" aria-label={label}>
      {marked
        ? <><g dangerouslySetInnerHTML={{ __html: squares(orientation, lastMove) }} /><Marks marks={shapes.marks} orientation={orientation} /><g dangerouslySetInnerHTML={{ __html: pieces(fen, orientation) }} /></>
        : <g dangerouslySetInnerHTML={{ __html: squares(orientation, lastMove) + pieces(fen, orientation) }} />}
      {shapes.arrows.length > 0 && <Arrows shapes={shapes} orientation={orientation} still />}
    </svg>
  );
});
