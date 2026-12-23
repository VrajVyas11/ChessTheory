import '@/games/classes.css';
import type { ReactNode } from 'react';
import { CLASS_NAME, type MoveClass } from '@/games';

const bang = (x: number) => <><path d={`M${x} 6.4v6.8`} /><path d={`M${x} 17.2v.1`} /></>;
const ask = (x: number) => <><path d={`M${x - 2.4} 8.4a2.5 2.5 0 1 1 3.7 2.3c-1 .6-1.3 1.2-1.3 2.4`} /><path d={`M${x} 17.2v.1`} /></>;
const GLYPH: Record<MoveClass, ReactNode> = {
  brilliant: <>{bang(9)}{bang(15)}</>,
  great: bang(12),
  best: <path d="M12 5.4l2 4.3 4.7.6-3.5 3.2.9 4.7-4.1-2.3-4.1 2.3.9-4.7-3.5-3.2 4.7-.6z" fill="currentColor" strokeWidth="1" />,
  excellent: <path d="M7.4 12.2L12 7.6l4.6 4.6M7.4 17L12 12.4l4.6 4.6" />,
  good: <path d="M7 12.6l3.4 3.4L17 8.8" />,
  book: <path d="M12 8.4c-1.6-1.2-3.4-1.5-5.6-1.4v8.8c2.2-.1 4 .2 5.6 1.4 1.6-1.2 3.4-1.5 5.6-1.4V7c-2.2-.1-4 .2-5.6 1.4zm0 0v8.4" strokeWidth="1.7" />,
  forced: <path d="M6.6 12h10M12.8 8l4 4-4 4" />,
  inaccuracy: <>{ask(9.2)}{bang(16)}</>,
  mistake: ask(12),
  miss: <path d="M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6" />,
  blunder: <>{ask(8.6)}{ask(15.8)}</>,
};

export const classColor = (cls: MoveClass): string => `var(--cls-${cls})`;

/** The round sign of a move class. Give it a `label` where no text says the same. */
export function ClassIcon({ cls, size = 18, label }: { cls: MoveClass; size?: number | string; label?: boolean }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} style={{ flex: 'none', color: 'var(--on-state)' }}
    role={label ? 'img' : undefined} aria-label={label ? CLASS_NAME[cls] : undefined} aria-hidden={label ? undefined : true}>
    <circle cx="12" cy="12" r="12" fill={classColor(cls)} />
    <g fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">{GLYPH[cls]}</g>
  </svg>;
}
