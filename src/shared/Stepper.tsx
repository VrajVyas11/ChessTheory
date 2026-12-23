import { Check } from 'lucide-react';
import { cx } from '@/ui';
import s from './shared.module.css';

export interface Step {
  id: string;
  label: string;
  /** What the step's button says when it can be opened: "See the moves again". */
  title?: string;
  /** Opens this step. Leave out while it can't be opened. */
  onSelect?: () => void;
}

/** Numbered steps in a row: finished ones ticked, the current one filled in. */
export function Stepper({ steps, at, done = [], label }: { steps: Step[]; at: string; done?: readonly string[]; label: string }) {
  return (
    <ol className={s.steps} aria-label={label}>
      {steps.map((x, i) => {
        const finished = done.includes(x.id);
        const now = x.id === at;
        const inner = (
          <>
            <span className={s.stepNo}>{finished ? <Check size={13} strokeWidth={2.6} aria-hidden="true" /> : i + 1}</span>
            <span className={s.stepLabel}>{x.label}</span>
            {finished && <span className="sr-only">(finished)</span>}
          </>
        );
        return (
          <li key={x.id} className={cx(s.step, finished && s.stepDone, now && s.stepNow)} aria-current={now ? 'step' : undefined}>
            {x.onSelect && !now ? <button type="button" title={x.title} onClick={x.onSelect}>{inner}</button> : <span className={s.stepBody}>{inner}</span>}
          </li>
        );
      })}
    </ol>
  );
}
