import { formatLine } from '@/domain/chess';
import type { Line, Repertoire } from '@/domain/types';
import { Moves } from './Moves';
import type { LineName } from './lineNames';

/** A line's moves from where its chapter begins, with the ones that set it apart in bold. */
export function LineMoves({ rep, line, name, whole }: { rep: Repertoire; line: Line; name: LineName; whole?: boolean }) {
  const firstPly = rep.nodes[line.nodeIds[0]!]!.ply;
  const from = whole || name.stem >= line.sans.length ? 0 : name.stem;
  return (
    <span>
      <span className="sr-only">{formatLine(line.sans.slice(from), firstPly + from)}</span>
      <span aria-hidden="true"><Moves sans={line.sans.slice(from)} firstPly={firstPly + from} strong={(i) => name.key.has(i + from)} /></span>
    </span>
  );
}
