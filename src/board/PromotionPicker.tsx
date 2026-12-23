import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { Color, Square } from '@/domain/types';
import { kindName, PIECE_SRC, type PieceCode } from './pieces';
import { toXY } from './position';
import s from './Board.module.css';

const KINDS = ['Q', 'N', 'R', 'B'] as const;

/** Four choices stacked from the promotion square towards the middle of the board. */
export function PromotionPicker({ square, orientation, onPick, onCancel }: {
  square: Square; orientation: Color; onPick: (kind: 'q' | 'n' | 'r' | 'b') => void; onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { x, y } = toXY(square, orientation);
  const down = y === 0;
  const side = square[1] === '8' ? 'w' : 'b';

  useEffect(() => { ref.current?.querySelector('button')?.focus({ preventScroll: true }); }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const buttons = [...ref.current!.querySelectorAll('button')];
    const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(from + (vertical && !down ? -step : step) + 4) % 4]!.focus();
  };

  return (
    <div className={s.scrim} onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onCancel(); }}>
      <div ref={ref} className={s.picker} role="dialog" aria-label="Promote to" onKeyDown={onKeyDown}
        style={{ left: `${x * 12.5}%`, [down ? 'top' : 'bottom']: 0, flexDirection: down ? 'column' : 'column-reverse' }}>
        {KINDS.map((k) => {
          const code: PieceCode = `${side}${k}`;
          return (
            <button key={k} type="button" aria-label={kindName(code)} onClick={() => onPick(k.toLowerCase() as 'q')}>
              <img src={PIECE_SRC[code]} alt="" draggable={false} decoding="sync" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
