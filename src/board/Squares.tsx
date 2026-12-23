import { memo, type CSSProperties } from 'react';
import type { Color, Square } from '@/domain/types';
import { pieceName, type PieceCode } from './pieces';
import { fromXY, type Placement } from './position';
import s from './Board.module.css';

interface Props {
  placement: Placement;
  orientation: Color;
  coordinates: boolean;
  selected: Square | null;
  targets: readonly Square[];
  movable: ReadonlySet<Square>;
  lastFrom?: Square;
  lastTo?: Square;
  check: Square | null;
  cursor: Square;
  label: string;
}

/** The board itself: 64 focusable grid cells carrying colours, highlights and coordinates. */
export const Squares = memo(function Squares(p: Props) {
  return (
    <div className={s.squares} role="grid" aria-label={p.label}>
      {Array.from({ length: 8 }, (_, y) => (
        <div key={y} className={s.row} role="row">
          {Array.from({ length: 8 }, (_, x) => {
            const sq = fromXY(x, y, p.orientation)!;
            return (
              <Cell key={x} square={sq} dark={(x + y) % 2 === 1} grain={GRAIN[y * 8 + x]!} piece={p.placement.get(sq)}
                rank={p.coordinates && x === 0 ? sq[1] : undefined}
                file={p.coordinates && y === 7 ? sq[0] : undefined}
                selected={sq === p.selected} target={p.targets.includes(sq)} movable={p.movable.has(sq)}
                last={sq === p.lastFrom || sq === p.lastTo} check={sq === p.check} focusable={sq === p.cursor} />
            );
          })}
        </div>
      ))}
    </div>
  );
});

interface CellProps {
  square: Square; dark: boolean; grain: CSSProperties; piece?: PieceCode; rank?: string; file?: string;
  selected: boolean; target: boolean; movable: boolean; last: boolean; check: boolean; focusable: boolean;
}

/** Which part of the plank each square is cut from, so no two neighbours look alike. */
const GRAIN = Array.from({ length: 64 }, (_, i) => ({ '--gx': `${(i * 37) % 101}%`, '--gy': `${(i * 61 + 13) % 101}%` }) as CSSProperties);

const flag = (on: boolean) => (on ? '' : undefined);

const Cell = memo(function Cell(c: CellProps) {
  return (
    <div role="gridcell" className={c.dark ? s.dark : s.light} style={c.grain} data-square={c.square} tabIndex={c.focusable ? 0 : -1}
      aria-label={c.piece ? `${c.square}, ${pieceName(c.piece)}` : c.square}
      aria-selected={c.selected || undefined}
      aria-description={c.target ? 'Legal move' : undefined}
      data-last={flag(c.last)} data-selected={flag(c.selected)} data-check={flag(c.check)}
      data-movable={flag(c.movable)} data-target={c.target ? (c.piece ? 'capture' : 'move') : undefined}>
      {c.rank && <span className={s.rank} aria-hidden="true">{c.rank}</span>}
      {c.file && <span className={s.file} aria-hidden="true">{c.file}</span>}
    </div>
  );
});
