import { useMemo } from 'react';
import { describePath } from '@/domain/tree';
import { LEVELS, type Level, type Line, type Repertoire } from '@/domain/types';
import { PositionThumb } from '@/shared';
import { useStore } from '@/store';
import { readiness, READY_MOVES, readyLimit } from '@/train';
import { ButtonLink } from '@/ui';
import { closes, gapLesson, gapName, howOften, percent } from './readyText';
import s from './readiness.module.css';

/** How many of the learner's games the lines learned so far would hold up in, and what costs the most. Without counts of real games there is nothing to say. */
export function Readiness({ rep, level, lines, next }: { rep: Repertoire; level: Level; lines: Line[]; /** The line shown above, which may teach the missing answer already. */ next?: Line }) {
  const cards = useStore((st) => st.cards);
  const r = useMemo(() => readiness(rep, level, lines, cards), [rep, level, lines, cards]);
  const further = LEVELS.find((l) => l.level === level + 1);
  const limit = useMemo(() => (further ? readyLimit(rep, further.level) : null), [rep, further]);
  if (!r) return null;
  const { ready, best, gap } = r;
  const more = further && limit !== null && limit - best >= 0.01 ? ` The ${further.name} level gets you to about ${percent(limit)}.` : '';
  return (
    <section className={s.ready} aria-label="How ready you are">
      <div className={s.score}>
        <h2>{ready ? `You’re ready for about ${percent(ready)} of the games you’ll get here` : `This level gets you ready for about ${percent(best)} of the games you’ll get here`}</h2>
        <div className={s.bar} role="img" aria-label={`Ready for ${percent(ready)}, and up to ${percent(best)} at this level`}><i style={{ width: `${ready * 100}%` }} /><i style={{ width: `${(best - ready) * 100}%` }} /></div>
        <p>
          {ready ? 'That is how often you know' : 'That is how often you’ll know'} every answer in your first {READY_MOVES} moves, estimated from games on Lichess.
          {!ready ? ' Every line you learn takes you closer.' : (gap ? ` This level can take you to about ${percent(best)}.` : ` In the others your opponent plays something this level doesn’t cover.${more}`)}
        </p>
      </div>
      {gap && (
        <div className={s.gap}>
          <PositionThumb rep={rep} nodeId={gap.node.id} eager className={s.board} />
          <div>
            <h3>{ready ? 'Biggest gap' : 'What to know first'}</h3>
            <strong title={gap.node.parentId === null ? undefined : describePath(rep, gap.node.id)}>{gapName(gap.node)}</strong>
            <p>It comes up {howOften(gap.share)}.{closes(rep, next, gap) && ' Your next line has the answer.'}</p>
            {!closes(rep, next, gap) && <ButtonLink to={gapLesson(gap)}>Learn this</ButtonLink>}
          </div>
        </div>
      )}
    </section>
  );
}
