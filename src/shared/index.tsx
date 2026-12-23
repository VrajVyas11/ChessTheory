import { Star } from 'lucide-react';
import { LEVELS, type Level, type Repertoire } from '@/domain/types';
import { getLines, useLevel, useStore } from '@/store';
import { STRENGTHS, type Progress, type Strength } from '@/train';
import { cx, IconButton, Meter, Segmented } from '@/ui';
import { ProgressRing, STRENGTH_SHARE } from './ProgressRing';
import s from './shared.module.css';

export * from './notes';
export { chapterLines } from './chapterLines';
export { Moves } from './Moves';
export { ScoreSheet } from './ScoreSheet';
export { PositionSquares } from './PositionSquares';
export { lineNames, shortChapter, type LineName } from './lineNames';
export { LineCard } from './LineCard';
export { LineMoves } from './LineMoves';
export { LineThumb, PositionThumb } from './LineThumb';
export { ProgressRing } from './ProgressRing';
export { Stepper, type Step } from './Stepper';

export const STRENGTH_NAME: Record<Strength, string> = { new: 'New', learning: 'Learning', known: 'Known', mastered: 'Mastered' };

/** `counts` adds how many lines the first level has and how many each further one brings. */
export function LevelPicker({ rep, counts }: { rep: Repertoire; counts?: boolean }) {
  const level = useLevel(rep);
  const setLevel = useStore((st) => st.setLevel);
  return (
    <Segmented<Level>
      label="Level" value={level} onChange={(l) => setLevel(rep.id, l)}
      options={LEVELS.map((l) => {
        if (!counts) return { value: l.level, label: l.name, title: l.blurb };
        const total = getLines(rep, l.level).length;
        const added = l.level === 1 ? total : total - getLines(rep, (l.level - 1) as Level).length;
        const says = l.level === 1 ? `${total} lines` : added > 0 ? `${added} more lines` : 'the same lines';
        return { value: l.level, title: `${l.blurb} ${says[0]!.toUpperCase()}${says.slice(1)}.`, label: <span className={s.levelName}>{l.name}<small><span aria-hidden="true">{l.level === 1 ? total : `+${Math.max(0, added)}`}</span><span className="sr-only">{says}</span></small></span> };
      })}
    />
  );
}

/** How well something is known: a small ring and the word for it. */
export function StrengthDot({ strength }: { strength: Strength }) {
  return <span className={cx(s.state, s[`state-${strength}`])}><ProgressRing value={STRENGTH_SHARE[strength]} size={13.5} />{STRENGTH_NAME[strength]}</span>;
}

export function ProgressMeter({ progress: p, label }: { progress: Progress; label: string }) {
  const share = (n: number) => (p.total ? n / p.total : 0);
  return (
    <Meter label={label} parts={[
      { value: share(p.mastered), color: 'var(--secondary)' },
      { value: share(p.known), color: 'color-mix(in oklab, var(--secondary) 62%, var(--surf-deep))' },
      { value: share(p.learning), color: 'color-mix(in oklab, var(--secondary) 30%, var(--surf-deep))' },
    ]} />
  );
}

export function ProgressKey() {
  return <p className={s.key}>{STRENGTHS.map((x) => <StrengthDot key={x} strength={x} />)}</p>;
}

export function SaveStar({ rep, nodeId, name }: { rep: Repertoire; nodeId: string; name: string }) {
  const saved = useStore((st) => st.saved.some((l) => l.repId === rep.id && l.nodeId === nodeId));
  const toggle = useStore((st) => st.toggleSaved);
  return (
    <IconButton size="sm" label={saved ? 'Remove from saved lines' : 'Save this line'} aria-pressed={saved} onClick={() => toggle(rep.id, nodeId, name)}>
      <Star size={15} className={cx(saved && s.starOn)} />
    </IconButton>
  );
}
