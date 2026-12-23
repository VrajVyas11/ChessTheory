import type { Strength } from '@/train';
import { cx } from '@/ui';
import s from './shared.module.css';

const R = 8;
const ROUND = 2 * Math.PI * R;

/** A thin ring that fills up from 0 to 1 and becomes a check when complete. Give it a label unless text beside it says the same. */
export function ProgressRing({ value, size = 18, label, className }: { value: number; size?: number; label?: string; className?: string }) {
  const full = value >= 1;
  return (
    <svg className={cx(s.ring, full && s.ringFull, className)} width={size} height={size} viewBox="0 0 20 20" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle className={s.ringTrack} cx="10" cy="10" r={R} />
      {full
        ? <path className={s.ringCheck} d="M6.3 10.3l2.5 2.5 4.9-5.3" />
        : value > 0 && <circle className={s.ringValue} cx="10" cy="10" r={R} strokeDasharray={`${Math.max(0.08, value) * ROUND} ${ROUND}`} transform="rotate(-90 10 10)" />}
    </svg>
  );
}

export const STRENGTH_SHARE: Record<Strength, number> = { new: 0, learning: 0.35, known: 0.7, mastered: 1 };
