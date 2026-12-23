import { useMemo } from 'react';
import type { Line, Repertoire } from '@/domain/types';
import { nodeCardKey, strength, type Cards } from '@/train';
import s from './shared.module.css';

/** One square for each position to learn. It fills in as you get to know the position. */
export function PositionSquares({ rep, lines, cards, label }: { rep: Repertoire; lines: Line[]; cards: Cards; label: string }) {
  const keys = useMemo(() => [...new Set(lines.flatMap((l) => l.decisions).map((id) => nodeCardKey(rep, rep.nodes[id]!)))], [rep, lines]);
  const known = keys.map((k) => strength(cards[k]));
  return (
    <span className={s.squares} role="img" aria-label={`${label}: ${known.filter((x) => x !== 'new').length} of ${keys.length} positions learned`}>
      {known.map((x, i) => <i key={i} data-s={x} />)}
    </span>
  );
}
