import { useMemo } from 'react';
import { Link } from 'react-router';
import type { Level, Line, Repertoire } from '@/domain/types';
import { useStore } from '@/store';
import { readiness } from '@/train';
import { closes, gapLesson, gapName, howOften, percent } from '../learn/readyText';
import s from './today.module.css';

/** The score from Your repertoire in one line, with the lesson that raises it the most. `next` is the line today's session teaches. */
export function ReadyLine({ rep, level, lines, next }: { rep: Repertoire; level: Level; lines: Line[]; next?: Line }) {
  const cards = useStore((st) => st.cards);
  const r = useMemo(() => readiness(rep, level, lines, cards), [rep, level, lines, cards]);
  if (!r) return null;
  const { ready, best, gap } = r;
  return (
    <section className={s.ready} aria-label="How ready you are">
      <div>
        <h2>{ready ? `Ready for about ${percent(ready)} of games in this opening` : `This level gets you ready for about ${percent(best)} of games`}</h2>
        <p>
          {!gap ? 'You have an answer to everything this level covers.'
            : `${ready ? 'Biggest gap' : 'What to know first'}: ${gap.node.parentId === null ? 'your first move' : gapName(gap.node)}, ${howOften(gap.share)}.${closes(rep, next, gap) ? ' Your next line has the answer.' : ''}`}
        </p>
      </div>
      {gap && !closes(rep, next, gap) ? <Link to={gapLesson(gap)}>Learn this</Link> : <Link to="/learn">See your chapters</Link>}
    </section>
  );
}
