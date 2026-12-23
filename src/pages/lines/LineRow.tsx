import { memo, type ReactNode } from 'react';
import { formatLine } from '@/domain/chess';
import { LEVELS, type Line, type Repertoire } from '@/domain/types';
import { LineThumb, SaveStar, StrengthDot, type LineName } from '@/shared';
import type { Strength } from '@/train';
import { rowMoves, whole } from './rowMoves';
import s from './lines.module.css';

/** The same as `LineMoves`, but plain moves are plain text: a row then has a handful of elements instead of dozens. */
function Moves({ rep, line, name }: { rep: Repertoire; line: Line; name: LineName }) {
  const moves = rowMoves(rep, line, name);
  const parts: ReactNode[] = [];
  let text = '';
  moves.forEach((m, i) => {
    if (!m.key) { text += `${whole(m.number + m.san)} `; return; }
    parts.push(text, <strong key={i} className={s.key}>{m.number && <span>{whole(m.number)}</span>}{whole(m.san)}</strong>);
    text = ' ';
  });
  const skipped = line.sans.length - moves.length;
  return (
    <>
      <span className="sr-only">{formatLine(line.sans.slice(skipped), rep.nodes[line.nodeIds[0]!]!.ply + skipped)}</span>
      <span aria-hidden="true">{parts}{text}</span>
    </>
  );
}

/** One line of the list. The list handles its events, so hundreds of rows need no handlers of their own. */
export const LineRow = memo(function LineRow({ rep, line, name, strength, selected, showLevel, at, of }: {
  rep: Repertoire; line: Line; name: LineName; strength: Strength; selected: boolean;
  /** The lowest level has only lines of its own, so there the word says nothing. */
  showLevel: boolean;
  /** Its place in the chapter. Screen readers can't count rows that aren't in the page. */
  at: number; of: number;
}) {
  return (
    <li className={s.row} data-line={line.id} data-selected={selected || undefined} aria-posinset={at} aria-setsize={of}>
      <button type="button" className={s.pick} aria-pressed={selected} tabIndex={selected ? 0 : -1}>
        <LineThumb rep={rep} line={line} />
        <span className={s.rowText}>
          <strong>{name.moves}</strong>
          <span><Moves rep={rep} line={line} name={name} /></span>
        </span>
        <span className={s.rowState}><StrengthDot strength={strength} />{showLevel && <span>{LEVELS[line.level - 1]!.name}</span>}</span>
      </button>
      <SaveStar rep={rep} nodeId={line.id} name={name.full} />
    </li>
  );
});
