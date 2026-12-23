import { Check } from 'lucide-react';
import type { Line, Repertoire } from '@/domain/types';
import { PositionThumb, type LineName } from '@/shared';
import { cx } from '@/ui';
import type { Trainer } from './useTrainer';
import s from './practice.module.css';

const SHOWN = 5;

/** A custom line may be named after a choice the learner still has to make. */
export function lessonName(rep: Repertoire, line: Line, name?: LineName) {
  if (!name) return undefined;
  for (const i of name.key) {
    if (line.decisions.includes(line.nodeIds[i - 1] ?? rep.rootId)) return name.chapter;
  }
  return name.full;
}

/** The lines of this session as pictures, with the current one marked. */
export function SessionLines({ rep, t, names }: { rep: Repertoire; t: Trainer; names: Map<string, LineName> }) {
  const lines = [...new Map(t.queue.map((r) => [r.line.id, r.line])).values()];
  const at = lines.findIndex((l) => l.id === t.run!.line.id);
  // A long review keeps its row short: the pictures around the current line.
  const from = Math.max(0, Math.min(at - 1, lines.length - SHOWN));
  return (
    <div className={s.session}>
      <ol aria-label="Lines in this session">
        {lines.slice(from, from + SHOWN).map((l) => {
          const done = t.completed.includes(l.id);
          const now = l.id === t.run!.line.id;
          const name = lessonName(rep, l, names.get(l.id));
          const position = now ? t.node.id : done ? l.id : l.decisions[0] ?? rep.rootId;
          return (
            // The name shows when the picture is pointed at, and is always there for screen readers.
            <li key={l.id} className={cx(now && s.lineNow, done && s.lineDone)} aria-current={now ? 'true' : undefined}>
              <PositionThumb rep={rep} nodeId={position} eager />
              {done && <Check size={11} strokeWidth={3} aria-hidden="true" />}
              <span className={s.tip}>{name}{done && ' (finished)'}</span>
            </li>
          );
        })}
      </ol>
      {!t.run!.graded.size ? <p>Missed moves</p> : lines.length > 1 && <p>Line {at + 1} of {lines.length}</p>}
    </div>
  );
}
