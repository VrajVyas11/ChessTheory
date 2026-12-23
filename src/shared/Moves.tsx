import { moveNumber } from '@/domain/chess';
import s from './shared.module.css';

/** Moves in reading order. Each one stays whole, so "O-O" never breaks across lines. */
export function Moves({ sans, firstPly = 1, dim = 0, strong }: {
  sans: readonly string[]; firstPly?: number; dim?: number;
  /** Picks the moves to set in bold. */
  strong?: (index: number) => boolean;
}) {
  return (
    <>
      {sans.map((san, i) => {
        const ply = firstPly + i;
        const numbered = ply % 2 === 1 || i === 0;
        const look = i < dim ? s.dim : strong?.(i) ? s.strong : s.move;
        return <span key={i}><span className={look}>{numbered && <span className={s.num}>{moveNumber(ply)}</span>}{san}</span>{' '}</span>;
      })}
    </>
  );
}
