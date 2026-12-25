import { useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type Ref } from 'react';
import type { Color, Square } from '@/domain/types';
import { PIECE_SRC } from './pieces';
import { fromXY, toXY, type Placement } from './position';
import { Squares } from './Squares';
import s from './Board.module.css';

/** The square under a point of the screen, or null beside the board. */
export function squareUnder(board: HTMLElement, x: number, y: number, orientation: Color): Square | null {
  const box = board.getBoundingClientRect();
  return box.width ? fromXY(Math.floor(((x - box.left) / box.width) * 8), Math.floor(((y - box.top) / box.height) * 8), orientation) : null;
}

const NONE: readonly Square[] = [];
const ALL: ReadonlySet<Square> = new Set(Array.from({ length: 64 }, (_, i) => `${'abcdefgh'[i % 8]}${1 + (i >> 3)}`));

/** A board without rules, for setting up a position. The page decides what a press on a square does. */
export function EditBoard({ ref, placement, orientation, coordinates, marked, lifted, label, onPress, onActivate, onErase }: {
  ref: Ref<HTMLDivElement>; placement: Placement; orientation: Color; coordinates: boolean;
  /** The square a piece is about to leave or to land on. */
  marked: Square | null;
  /** The piece on this square is in the user's hand. */
  lifted: Square | null;
  label: string;
  onPress: (square: Square, e: PointerEvent) => void;
  /** Enter or Space on a square, and clicks by assistive technology. */
  onActivate: (square: Square) => void;
  onErase: (square: Square) => void;
}) {
  const [cursor, setCursor] = useState<Square>('e2');
  const squareOf = (e: { target: EventTarget }) => (e.target as Element).closest<HTMLElement>('[data-square]')?.dataset.square;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const square = squareOf(e);
    if (!square || e.ctrlKey || e.metaKey || e.altKey) return;
    const { x, y } = toXY(square, orientation);
    const next = { ArrowLeft: [x - 1, y], ArrowRight: [x + 1, y], ArrowUp: [x, y - 1], ArrowDown: [x, y + 1], Home: [0, y], End: [7, y] }[e.key];
    if (next) {
      const to = fromXY(next[0]!, next[1]!, orientation);
      if (to) e.currentTarget.querySelector<HTMLElement>(`[data-square="${to}"]`)?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') onActivate(square);
    else if (e.key === 'Delete' || e.key === 'Backspace') onErase(square);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className={s.frame} data-coordinates={coordinates || undefined}>
      <div ref={ref} className={s.board}
        onPointerDown={(e) => { const square = squareOf(e); if (square) onPress(square, e); }}
        onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}
        onClick={(e: MouseEvent) => { const square = squareOf(e); if (square && e.detail === 0) onActivate(square); }}
        onKeyDown={onKeyDown} onFocus={(e) => { const square = squareOf(e); if (square) setCursor(square); }}>
        <Squares placement={placement} orientation={orientation} coordinates={coordinates} selected={marked} targets={NONE} movable={ALL} check={null} cursor={cursor} label={label} />
        <div key={orientation} className={s.pieces} aria-hidden="true">
          {[...placement].map(([square, code]) => {
            const { x, y } = toXY(square, orientation);
            return <img key={square + code} className={s.piece} src={PIECE_SRC[code]} alt="" draggable={false} data-piece={code} data-at={square}
              data-look={square === lifted ? 'origin' : undefined} style={{ '--x': `${x * 100}%`, '--y': `${y * 100}%` } as React.CSSProperties} />;
          })}
        </div>
      </div>
    </div>
  );
}
