import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { Line, Repertoire } from '@/domain/types';
import type { LineName } from '@/shared';
import type { Strength } from '@/train';
import { LineRow } from './LineRow';
import { rowHeights } from './rowHeight';
import s from './lines.module.css';

export interface Group { id: string; name: string; lines: Line[] }

/** Rows this many pixels above and below the screen are drawn ahead, a little at a time, so that scrolling neither stalls nor shows a gap. */
const MARGIN = 450;
/** The height of a row before there is one on the page to work it out from. */
const TYPICAL = 84;

/** Row heights at one width of the list: measured where a row has been on the page, worked out where not. */
interface Sizes { width: number; work: ReturnType<typeof rowHeights> | null; seen: Map<string, number> }
const UNKNOWN: Sizes = { width: 0, work: null, seen: new Map() };

interface Props {
  rep: Repertoire; groups: Group[]; names: Map<string, LineName>; strengths: Map<string, Strength>; selected: Line | undefined; showLevel: boolean;
  /** The preview, when it goes under the selected row instead of beside the list. */
  inline: ReactNode;
}

/**
 * The lines by chapter. Only the rows near the screen and the selected one, which holds the keyboard focus, are in the
 * page; blank items keep the space of the others. Every chapter heading is always there.
 */
export const LineGroups = memo(function LineGroups({ rep, groups, names, strengths, selected, showLevel, inline }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState(UNKNOWN);

  const fit = useCallback((force?: boolean) => {
    const width = box.current?.clientWidth;
    const row = box.current?.querySelector<HTMLElement>('[data-line]');
    if (width && row) setSizes((now) => (now.width === width && !force ? now : { width, work: rowHeights(row, rep), seen: new Map() }));
  }, [rep]);
  // Before the browser paints, so that the list has its full height from the start.
  useLayoutEffect(() => { if (!sizes.work) fit(); }, [fit, sizes, groups]);
  useEffect(() => {
    const resized = new ResizeObserver(() => fit());
    const fontCame = () => fit(true);
    resized.observe(box.current!);
    document.fonts?.addEventListener('loadingdone', fontCame);
    return () => { resized.disconnect(); document.fonts?.removeEventListener('loadingdone', fontCame); };
  }, [fit]);

  let above = 0;
  return (
    <div ref={box}>
      {groups.map((g) => {
        const first = Math.max(0, Math.min(g.lines.length, Math.ceil(innerHeight / TYPICAL) - above));
        above += g.lines.length + 1;
        const own = selected && g.lines.includes(selected);
        return (
          <Chapter key={g.id} rep={rep} group={g} first={first} sizes={sizes} names={names} strengths={strengths} showLevel={showLevel}
            selected={own ? selected : undefined} inline={own ? inline : null} page={groups} previewAt={inline ? selected?.id : undefined} />
        );
      })}
    </div>
  );
});

interface ChapterProps extends Omit<Props, 'groups'> {
  group: Group; sizes: Sizes;
  /** How many rows to draw before the page can be measured. */
  first: number;
  /** These two only say that something above may have moved this chapter. */
  page: Group[]; previewAt: string | undefined;
}

const Chapter = memo(function Chapter({ rep, group, first, sizes, names, strengths, selected, showLevel, inline, page, previewAt }: ChapterProps) {
  const { lines } = group;
  const list = useRef<HTMLUListElement>(null);
  const [[from, to], setRange] = useState<readonly [number, number]>([0, first]);
  const [corrected, setCorrected] = useState(0);
  const chosen = selected ? lines.indexOf(selected) : -1;

  /** Where each row starts, and where the last one ends. */
  const starts = useMemo(() => {
    const at = [0];
    for (const l of lines) at.push(at.at(-1)! + (sizes.seen.get(l.id) ?? sizes.work?.(l, names.get(l.id)!) ?? TYPICAL));
    return at;
    // `corrected` says that `sizes.seen` has changed.
  }, [lines, names, sizes, corrected]);

  /** Sees which rows are near the screen. */
  const look = useCallback(() => {
    const top = list.current!.getBoundingClientRect().top;
    const preview = chosen < 0 ? 0 : list.current!.querySelector<HTMLElement>('[data-inline]')?.offsetHeight ?? 0;
    const startOf = (i: number) => top + starts[i]! + (chosen >= 0 && i > chosen ? preview : 0);
    const within = (margin: number): readonly [number, number] => {
      let a = 0;
      while (a < lines.length && startOf(a + 1) <= -margin) a++;
      let b = a;
      while (b < lines.length && startOf(b) < innerHeight + margin) b++;
      return a === b ? [0, 0] : [a, b];
    };
    const near = within(MARGIN);
    const [a, b] = within(0);
    // What is on screen can't wait. Everything else can.
    setRange((now) => (a === b || (now[0] <= a && now[1] >= b) ? now : [a, b]));
    startTransition(() => setRange((now) => (now[0] === near[0] && now[1] === near[1] ? now : near)));
  }, [lines, starts, chosen]);

  useLayoutEffect(look, [look, page, previewAt]);
  // Rows that turn out higher or lower than was worked out are corrected before the browser paints.
  useLayoutEffect(() => {
    let off = false;
    for (const row of list.current!.querySelectorAll<HTMLElement>('[data-line]')) {
      const i = Number(row.getAttribute('aria-posinset')) - 1;
      const id = row.dataset.line!;
      if (!sizes.work || sizes.seen.has(id)) continue;
      const height = row.getBoundingClientRect().height;
      sizes.seen.set(id, height);
      if (Math.abs(height - (starts[i + 1]! - starts[i]!)) >= 1) off = true;
    }
    if (off) setCorrected((n) => n + 1);
  }, [from, to, chosen, starts, sizes]);
  useEffect(() => {
    addEventListener('scroll', look, { passive: true });
    addEventListener('resize', look);
    return () => { removeEventListener('scroll', look); removeEventListener('resize', look); };
  }, [look]);

  /** Rows already made. Scrolling changes which are shown, not what is in them. */
  const made = useMemo(() => new Map<string, ReactElement>(), [rep, lines, names, strengths, showLevel, chosen]);
  const rowAt = (line: Line, i: number) => {
    let row = made.get(line.id);
    if (!row) made.set(line.id, row = <LineRow key={line.id} rep={rep} line={line} name={names.get(line.id)!} strength={strengths.get(line.id)!} selected={i === chosen} showLevel={showLevel} at={i + 1} of={lines.length} />);
    return row;
  };
  const items: ReactNode[] = [];
  let done = 0;
  const skipTo = (i: number) => {
    if (i > done) items.push(<li key={`to-${i === lines.length ? 'end' : i === chosen ? 'chosen' : 'screen'}`} role="presentation" style={{ height: starts[i]! - starts[done]! }} />);
  };
  lines.forEach((line, i) => {
    if ((i < from || i >= to) && i !== chosen) return;
    skipTo(i);
    items.push(rowAt(line, i));
    if (inline && i === chosen) items.push(<li key="preview" role="presentation" className={s.inline} data-inline="">{inline}</li>);
    done = i + 1;
  });
  skipTo(lines.length);
  return (
    <section className={s.group}>
      <h2>{group.name}<span>{lines.length}</span></h2>
      <ul ref={list}>{items}</ul>
    </section>
  );
});
