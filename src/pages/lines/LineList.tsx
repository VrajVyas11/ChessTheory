import { Compass, Play } from 'lucide-react';
import { useCallback, useDeferredValue, useMemo, useState, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react';
import { flushSync } from 'react-dom';
import type { Line, Repertoire } from '@/domain/types';
import type { LineName } from '@/shared';
import type { Strength } from '@/train';
import { ButtonLink } from '@/ui';
import { LineGroups, type Group } from './LineGroups';
import { LinePreview } from './LinePreview';
import { useWide } from './useWide';
import s from './lines.module.css';

const rowId = (e: SyntheticEvent) => (e.target as Element).closest<HTMLElement>('[data-line]')?.dataset.line ?? null;

/** The list and the board that follows it. Apart from the filters, so that moving the mouse over the list redraws only the board. */
export function LineList({ rep, groups, names, strengths, showLevel, before, children }: {
  rep: Repertoire; groups: Group[]; names: Map<string, LineName>; strengths: Map<string, Strength>; showLevel: boolean;
  before?: ReactNode; children?: ReactNode;
}) {
  /** The line that was clicked or focused, and the one the mouse is over. */
  const [picked, setPicked] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const hovered = useDeferredValue(over);
  const wide = useWide('(min-width: 970px)');

  // Rows are shown by chapter, so the first one on screen need not be the first of the level.
  const order = useMemo(() => groups.flatMap((g) => g.lines), [groups]);
  const byId = useMemo(() => new Map(order.map((l) => [l.id, l])), [order]);
  const selected: Line | undefined = byId.get(picked ?? '') ?? order[0];
  const onBoard = (wide && byId.get(hovered ?? '')) || selected;

  const pick = useCallback((e: SyntheticEvent) => {
    const id = rowId(e);
    if (id) setPicked(id);
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!by || !selected || !(e.target as Element).closest('[data-line]')) return;
    const next = order[order.indexOf(selected) + by];
    if (!next) return;
    e.preventDefault();
    // The selected row is always in the page, so once it is selected it can take the focus, which scrolls it into view.
    const list = e.currentTarget;
    flushSync(() => setPicked(next.id));
    list.querySelector<HTMLElement>(`[data-line="${next.id}"] button`)?.focus();
  };

  const preview = useMemo(() => onBoard && (
    <LinePreview rep={rep} line={onBoard} title={names.get(onBoard.id)!.full} card={wide}>
      <h2>{names.get(onBoard.id)!.full}</h2>
      <div className={s.actions}>
        {onBoard.decisions.length > 0 && <ButtonLink to={`/train?mode=line&line=${onBoard.id}`} variant="primary" size="lg"><Play size={15} aria-hidden="true" />Train this line</ButtonLink>}
        <ButtonLink to={`/explore?node=${onBoard.id}`} variant="ghost" size="lg"><Compass size={15} aria-hidden="true" />Explore</ButtonLink>
      </div>
    </LinePreview>
  ), [rep, onBoard, names, wide]);

  return (
    <div className={s.columns}>
      <div onPointerOver={(e) => e.pointerType === 'mouse' && setOver(rowId(e))} onPointerLeave={() => setOver(null)} onClick={pick} onFocus={pick} onKeyDown={onKeyDown}>
        {before}
        <LineGroups rep={rep} groups={groups} names={names} strengths={strengths} selected={selected} showLevel={showLevel} inline={wide ? null : preview} />
        {children}
      </div>
      {wide && preview && <aside className={s.aside}>{preview}</aside>}
    </div>
  );
}
