import { formatScore } from '@/domain/chess';
import { chanceFor, CLASS_NAME, isKey, type MoveClass } from '@/games';
import { classColor } from './ClassIcon';
import s from './graph.module.css';

/** White's winning chances over the game. White's share is the light area. Click, drag or use the arrow keys to move along it. */
export function Graph({ evals, classes, at, onJump, tall }: {
  evals: (number | null)[]; classes: (MoveClass | null | undefined)[]; at?: number; onJump?: (ply: number) => void; tall?: boolean;
}) {
  const max = evals.length - 1;
  if (max < 1) return null;
  const y = (cp: number) => 100 - chanceFor('white', cp);
  // Positions that are still to come are left out; the line runs between the known ones.
  const known = evals.flatMap((cp, i) => (cp === null ? [] : [{ i, y: y(cp) }]));
  const line = known.map((p) => `${p.i},${p.y.toFixed(1)}`).join(' ');
  const end = known.at(-1);
  const score = at === undefined ? null : evals[at] ?? null;
  return <div className={s.graph} data-tall={tall || undefined}>
    <svg viewBox={`0 0 ${max} 100`} preserveAspectRatio="none" aria-hidden="true">
      {end && known.length > 1 && <>
        <polygon className={s.black} points={`${known[0]!.i},0 ${line} ${end.i},0`} />
        <polygon className={s.white} points={`${known[0]!.i},100 ${line} ${end.i},100`} />
      </>}
      <path className={s.middle} d={`M0 50H${max}`} vectorEffect="non-scaling-stroke" />
    </svg>
    {classes.map((cls, i) => cls && isKey(cls) && evals[i + 1] != null && (
      <i key={i} className={s.dot} title={CLASS_NAME[cls]} style={{ left: `${((i + 1) / max) * 100}%`, top: `${y(evals[i + 1]!)}%`, background: classColor(cls) }} />
    ))}
    {at !== undefined && <i className={s.now} style={{ left: `${(at / max) * 100}%` }} />}
    {onJump && <input type="range" aria-label="Evaluation by move" min={0} max={max} value={at ?? 0}
      aria-valuetext={`After ${at ?? 0} half moves${score === null ? '' : `, ${formatScore(score)}`}`} onChange={(e) => onJump(Number(e.target.value))} />}
  </div>;
}
