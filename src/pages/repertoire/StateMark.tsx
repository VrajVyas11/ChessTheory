import { ProgressRing } from '@/shared';
import type { BranchProgress, State } from './progress';
import s from './repertoire.module.css';

export type Mark = State | 'weak';
export const MARK_NAME: Record<Mark, string> = { learned: 'Learned', learning: 'Still learning', weak: 'Missed before', new: 'Not started' };

/** What a branch is marked with. Weak moves show on the branch they are in, or on the folded one that hides them. */
export const markOf = (p: BranchProgress, open: boolean): Mark => ((open ? p.weakHere : p.weak) > 0 ? 'weak' : p.state);

/** Four shapes, so that they can be told apart without their colours. */
export function StateMark({ mark, share = 0.4 }: { mark: Mark; share?: number }) {
  if (mark === 'weak') {
    return (
      <svg className={s.weakMark} width={16} height={16} viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="9.2" /><path d="M10 5.6v5.2M10 14v.2" />
      </svg>
    );
  }
  // Never quite full before every line is learned.
  const value = mark === 'learned' ? 1 : mark === 'learning' ? Math.min(0.88, Math.max(0.12, share)) : 0;
  return <span className={mark === 'new' ? s.newMark : undefined}><ProgressRing value={value} size={16} /></span>;
}
