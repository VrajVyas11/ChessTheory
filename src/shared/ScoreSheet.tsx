import { useEffect, useRef } from 'react';
import { cx } from '@/ui';
import s from './shared.module.css';

interface Props {
  sans: readonly string[];
  /** Ply of the first move: 1 is White's first move, 2 is Black's. */
  firstPly?: number;
  /** How many moves have been played. The last of them is marked. */
  at: number;
  /** Rows to rule for the whole line, so its length shows before the moves do. */
  length?: number;
  /** Write in moves that haven't been played yet. */
  showAhead?: boolean;
  onPick?: (at: number) => void;
}

/** The moves as players write them down: numbered rows, White on the left and Black on the right. */
export function ScoreSheet({ sans, firstPly = 1, at, length = sans.length, showAhead, onPick }: Props) {
  const ref = useRef<HTMLOListElement>(null);
  const first = Math.ceil(firstPly / 2);
  const rows = Math.ceil((firstPly + Math.max(length, sans.length) - 1) / 2) - first + 1;

  // Keep the current row in view without moving the page.
  useEffect(() => {
    const list = ref.current;
    const row = list?.querySelector<HTMLElement>('[aria-current]')?.closest('li');
    if (list && row) list.scrollTop = row.offsetTop - list.clientHeight / 2;
  }, [at]);

  return (
    <ol ref={ref} className={s.sheet} aria-label="Moves">
      {Array.from({ length: Math.max(rows, 1) }, (_, r) => (
        <li key={r}>
          <span className={s.sheetNo}>{first + r}</span>
          {[1, 2].map((side) => {
            const i = (first + r - 1) * 2 + side - firstPly;
            const san = i >= 0 && (i < at || showAhead) ? sans[i] : undefined;
            const look = cx(s.cell, i === at - 1 && s.cellNow, i >= at && s.cellAhead);
            if (san === undefined) return <span key={side} className={s.cell} />;
            const now = i === at - 1 ? 'step' as const : undefined;
            return onPick
              ? <button key={side} type="button" className={look} aria-current={now} onClick={() => onPick(i + 1)}>{san}</button>
              : <span key={side} className={look} aria-current={now}>{san}</span>;
          })}
        </li>
      ))}
    </ol>
  );
}
