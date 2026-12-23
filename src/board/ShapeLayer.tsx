import { memo, useId } from 'react';
import type { Arrow, Color, Mark, Shapes, Square } from '@/domain/types';
import { arrowPath } from './arrows';
import { toXY } from './position';
import s from './Board.module.css';

export const NO_SHAPES: Shapes = { arrows: [], marks: [] };
export const arrowKey = (a: { from: Square; to: Square }) => a.from + a.to;

/** An arrow or mark being drawn. Once `done`, it stays only to say that this shape needs no draw-in animation. */
export interface Draft { from: Square; to: Square; done: boolean }

interface Item extends Arrow { key: string; still: boolean; faint: boolean }

function collect(shapes: Shapes, userShapes: Shapes, draft: Draft | null, still: boolean): Item[] {
  const items = new Map<string, Item>();
  for (const a of shapes.arrows) {
    const key = `${a.tone}-${arrowKey(a)}`;
    if (a.from !== a.to) items.set(key, { ...a, key, still, faint: false });
  }
  const drawn = draft && draft.from !== draft.to ? `hand-${arrowKey(draft)}` : null;
  for (const a of userShapes.arrows) {
    const key = `hand-${arrowKey(a)}`;
    // Drawing over an existing arrow removes it, so it fades while the button is down.
    if (a.from !== a.to) items.set(key, { ...a, key, still: still || key === drawn, faint: key === drawn && !draft!.done });
  }
  if (draft && drawn && !draft.done && !items.has(drawn)) {
    items.set(drawn, { from: draft.from, to: draft.to, tone: 'user', key: drawn, still: true, faint: false });
  }
  return [...items.values()];
}

const span = (a: Arrow) => Math.hypot(a.from.charCodeAt(0) - a.to.charCodeAt(0), a.from.charCodeAt(1) - a.to.charCodeAt(1));

interface Props { shapes: Shapes; userShapes?: Shapes; draft?: Draft | null; orientation: Color; still?: boolean }

/** Arrow outlines as SVG elements, long ones first so short ones stay visible on top. */
export function Arrows({ shapes, userShapes = NO_SHAPES, draft = null, orientation, still = false }: Props) {
  const id = useId();
  const items = collect(shapes, userShapes, draft, still).sort((a, b) => span(b) - span(a));
  const into = new Map<Square, Set<Square>>();
  for (const a of items) into.set(a.to, (into.get(a.to) ?? new Set()).add(a.from));

  return items.map((a) => {
    const path = arrowPath(a.from, a.to, orientation, into.get(a.to)!.size > 1);
    const mask = `${id}${a.key}`;
    return (
      <g key={a.key} className={s[`tone-${a.tone}`]} data-arrow={arrowKey(a)} data-tone={a.tone}>
        {!a.still && (
          <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="8" height="8">
            <path className={s.reveal} d={path.spine} pathLength={1} />
          </mask>
        )}
        <path className={a.faint ? s.arrowFaint : s.arrow} d={path.outline} mask={a.still ? undefined : `url(#${mask})`} />
      </g>
    );
  });
}

export function Marks({ marks, orientation }: { marks: Mark[]; orientation: Color }) {
  const seen = new Set<string>();
  return marks.map((m) => {
    const key = m.tone + m.square;
    if (seen.has(key)) return null;
    seen.add(key);
    const { x, y } = toXY(m.square, orientation);
    return (
      <rect key={key} className={`${s.mark} ${s[`tone-${m.tone}`]}`} data-mark={m.square} data-tone={m.tone}
        x={x + 0.05} y={y + 0.05} width={0.9} height={0.9} rx={0.07} />
    );
  });
}

export const ArrowLayer = memo(function ArrowLayer(props: Props) {
  return <svg className={s.arrows} viewBox="0 0 8 8" aria-hidden="true"><Arrows {...props} /></svg>;
});

/** Marks lie under the pieces, so a marked piece stays crisp. */
export const MarkLayer = memo(function MarkLayer({ shapes, userShapes = NO_SHAPES, orientation }: Props) {
  return (
    <svg className={s.marks} viewBox="0 0 8 8" aria-hidden="true">
      <Marks marks={shapes.marks} orientation={orientation} />
      <g><Marks marks={userShapes.marks} orientation={orientation} /></g>
    </svg>
  );
});
