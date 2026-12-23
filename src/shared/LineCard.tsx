import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Line, Repertoire } from '@/domain/types';
import { cx } from '@/ui';
import type { LineName } from './lineNames';
import { LineMoves } from './LineMoves';
import { LineThumb } from './LineThumb';
import s from './shared.module.css';

interface Props {
  rep: Repertoire;
  line: Line;
  name: LineName;
  /** Makes the whole card a link. */
  to?: string;
  /** Leave the chapter out where the page already says it. */
  inChapter?: boolean;
  eager?: boolean;
  /** Under the moves: state, level or a remark. */
  children?: ReactNode;
  className?: string;
}

/** A line as a picture of where it ends, its name and its moves. */
export function LineCard({ rep, line, name, to, inChapter, eager, children, className }: Props) {
  const body = (
    <>
      <LineThumb rep={rep} line={line} eager={eager} />
      <span className={s.lineText}>
        <strong>{inChapter ? name.moves : name.full}</strong>
        <span className={s.lineMoves}><LineMoves rep={rep} line={line} name={name} /></span>
        {children && <span className={s.lineMeta}>{children}</span>}
      </span>
    </>
  );
  return to ? <Link to={to} className={cx(s.line, className)}>{body}</Link> : <div className={cx(s.line, className)}>{body}</div>;
}
