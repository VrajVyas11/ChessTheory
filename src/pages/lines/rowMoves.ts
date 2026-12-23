import { moveNumber } from '@/domain/chess';
import type { Line, Repertoire } from '@/domain/types';
import type { LineName } from '@/shared';

export interface RowMove { number: string; san: string; key: boolean }

/** A line's moves from where its chapter begins, like `LineMoves` shows them. */
export function rowMoves(rep: Repertoire, line: Line, name: LineName): RowMove[] {
  const from = name.stem >= line.sans.length ? 0 : name.stem;
  const firstPly = rep.nodes[line.nodeIds[0]!]!.ply;
  return line.sans.slice(from).map((san, i) => {
    const ply = firstPly + from + i;
    return { number: ply % 2 === 1 || i === 0 ? moveNumber(ply) : '', san, key: name.key.has(from + i) };
  });
}

/** Keeps a move in one piece where a line ends: no break after the hyphen of "O-O" or the dots of "4…". */
export const whole = (move: string) => move.replace(/[-…]/g, '$&\u2060');
