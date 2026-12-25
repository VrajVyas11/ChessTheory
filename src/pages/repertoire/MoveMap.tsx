import { CornerDownRight, Minus, Plus } from 'lucide-react';
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { Repertoire } from '@/domain/types';
import { cx } from '@/ui';
import { GAP, layoutMap, layoutOutline, neighbour, textWidth, type Placed, type Size } from './layout';
import { above, type Branch, type RepertoireMap } from './map';
import type { BranchProgress } from './progress';
import { markOf, StateMark } from './StateMark';
import { count, inLine, opponent, parts, percent, spoken } from './text';
import { useView } from './useView';
import s from './repertoire.module.css';

/** The first row of a branch, what a chapter's name adds, and the space below. The style sheet uses the same numbers. */
const ROW = 26, NAME = 14, SPACE = 9;
const OUTLINE_ROW = 44, OUTLINE_MORE = 18;
/** Empty border around the map, and the bend of its lines. */
const EDGE = 14, BEND = 7;
/** How far the map can be made smaller and larger. */
export const ZOOM = { min: 0.25, max: 1.6 };

function wideSize(rep: Repertoire, b: Branch, open: boolean): Size {
  const { theirs, mine, rest } = parts(rep, b);
  const tile = (text: string) => 10 + textWidth(text) * 10.6;
  let width = b.moves.length ? 24 : 43;
  if (theirs) width += tile(inLine(theirs, true)) + (theirs.share === undefined ? 0 : 4 + textWidth(percent(theirs.share)) * 10.1);
  if (mine) width += tile(inLine(mine, !theirs));
  if (rest.length) width += 8 + textWidth(rest.map((n) => inLine(n, false)).join('  ')) * 10.9;
  if (b.chapter) width = Math.max(width, Math.min(24 + textWidth(b.chapter) * 10.4, 205));
  // The button that folds, or the number at the end of a line and the way to where it goes on.
  return { width: Math.ceil(width) + (b.parentId === null ? 0 : b.children.length ? (open ? 4 : 22 + 7 * String(b.lines).length) : b.joins ? 104 : 38), height: (b.chapter ? ROW + NAME : ROW) + SPACE, long: rest.length > 0 };
}
const outlineSize = (b: Branch): Size => ({ width: 0, height: b.chapter || b.moves.length > 2 ? OUTLINE_ROW + OUTLINE_MORE : OUTLINE_ROW });

interface Props {
  rep: Repertoire;
  map: RepertoireMap;
  progress: Map<string, BranchProgress>;
  open: ReadonlySet<string>;
  selected: string;
  /** The branch to bring into sight. A new object asks again. */
  look: { id: string; first?: boolean };
  zoom: number;
  onZoom: (zoom: number) => void;
  /** Asks for the zoom that shows the whole tree. A new object asks again. */
  fit: object | null;
  /** One branch under the other, for phones. The page scrolls it. */
  outline: boolean;
  onSelect: (id: string) => void;
  /** Chosen with the arrow keys, which don't unfold anything on the way. */
  onStep: (id: string) => void;
  onFold: (id: string) => void;
  onGo: (nodeId: string) => void;
}

export function MoveMap({ rep, map, progress, open, selected, look, zoom: asked, onZoom, fit, outline, onSelect, onStep, onFold, onGo }: Props) {
  const uid = useId();
  const zoom = outline ? 1 : asked;
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(330);
  useEffect(() => {
    if (!outline || !canvas.current) return;
    const el = canvas.current;
    const read = () => el.clientWidth && setRoom(el.clientWidth);
    read();
    const size = new ResizeObserver(read);
    size.observe(el);
    return () => size.disconnect();
  }, [outline]);

  const layout = useMemo(() => {
    if (outline) return layoutOutline(map, open, outlineSize, room);
    return layoutMap(map, open, (b) => wideSize(rep, b, open.has(b.id)));
  }, [rep, map, open, outline, room]);
  const byId = useMemo(() => new Map(layout.items.map((i) => [i.branch.id, i])), [layout]);
  const onPath = useMemo(() => new Set([...above(map, selected), selected]), [map, selected]);
  const view = useView(canvas, outline ? null : frame, zoom);
  const near = (from: number, to: number) => to >= view.from && from <= view.to;

  // What is in the middle, or under the mouse, stays there while everything around it grows or shrinks.
  const at = useRef<{ x: number; y: number } | null>(null);
  const drawn = useRef(zoom);
  useLayoutEffect(() => {
    const el = frame.current!;
    const { x, y } = at.current ?? { x: el.clientWidth / 2, y: el.clientHeight / 2 };
    const by = zoom / drawn.current;
    at.current = null;
    drawn.current = zoom;
    if (by !== 1) { el.scrollLeft = (el.scrollLeft + x) * by - x; el.scrollTop = (el.scrollTop + y) * by - y; }
  }, [zoom]);
  useEffect(() => {
    const el = frame.current!;
    if (outline) return;
    // Two fingers on a touchpad arrive as a wheel with Ctrl. React's own handler could not keep the page from zooming.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const box = el.getBoundingClientRect();
      at.current = { x: e.clientX - box.left, y: e.clientY - box.top };
      onZoom(drawn.current * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 300));
    };
    // The map can also be pulled along with the mouse. A finger scrolls it anyway.
    let from: { x: number; y: number; left: number; top: number } | null = null;
    let pulled = false;
    const down = (e: PointerEvent) => {
      pulled = false;
      const box = el.getBoundingClientRect();
      const onMap = e.clientX < box.left + el.clientWidth && e.clientY < box.top + el.clientHeight;
      from = e.pointerType === 'mouse' && e.button === 0 && onMap ? { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop } : null;
    };
    const move = (e: PointerEvent) => {
      if (!from) return;
      if (!(e.buttons & 1)) { from = null; return; }
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (!pulled && Math.hypot(dx, dy) < 5) return;
      pulled = true;
      el.dataset.pulled = '';
      el.scrollLeft = from.left - dx;
      el.scrollTop = from.top - dy;
    };
    const up = () => { from = null; delete el.dataset.pulled; };
    // Letting go over a move does not choose it.
    const click = (e: globalThis.MouseEvent) => { if (pulled) { e.stopPropagation(); pulled = false; } };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('pointerdown', down);
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    el.addEventListener('click', click, true);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('pointerdown', down);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      el.removeEventListener('click', click, true);
    };
  }, [outline, onZoom]);
  const whole = useRef(layout);
  whole.current = layout;
  useEffect(() => {
    const el = frame.current!;
    if (!fit || !el.clientWidth) return;
    onZoom(Math.min(1, el.clientWidth / (whole.current.width + 2 * EDGE), el.clientHeight / (whole.current.height + 2 * EDGE)));
    el.scrollTo?.({ top: 0, left: 0 });
  }, [fit, onZoom]);

  const latest = useRef({ byId, outline, zoom });
  latest.current = { byId, outline, zoom };
  useEffect(() => {
    const show = () => {
      const { byId, outline, zoom } = latest.current;
      const item = byId.get(look.id);
      if (!item || !canvas.current) return;
      if (outline) revealInPage(canvas.current, item, !!look.first);
      else if (frame.current) reveal(frame.current, item, byId, zoom, !!look.first);
    };
    // The page is put at its top when it opens. This comes after that.
    if (!look.first) return show();
    const wait = requestAnimationFrame(show);
    return () => cancelAnimationFrame(wait);
  }, [look]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (!outline && '+=-0'.includes(e.key)) {
      e.preventDefault();
      onZoom(e.key === '0' ? 1 : zoom * (e.key === '-' ? 1 / 1.2 : 1.2));
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (byId.get(selected)?.branch.children.length) onFold(selected);
      return;
    }
    const item = byId.get(selected);
    if (e.key === 'ArrowRight' && item && !item.open && item.branch.children.length) {
      e.preventDefault();
      onFold(selected);
      return;
    }
    const next = neighbour(layout.items, selected, e.key, outline);
    if (next || e.key.startsWith('Arrow')) e.preventDefault();
    if (next && next !== selected) onStep(next);
  };

  const mid = outline ? OUTLINE_ROW / 2 : ROW / 2;
  // One shape for each colour, or a stem would get thicker with every branch drawn over it. The later ones lie on top.
  const wires = { new: '', learning: '', learned: '', path: '' };
  for (const p of layout.items) {
    if (!p.open || !near(p.y, p.until)) continue;
    const trunk = outline ? p.x + 14 : p.x + p.width + GAP / 2;
    for (const c of p.branch.children) {
      const to = byId.get(c)!;
      if (!near(p.y, to.y + mid)) continue;
      const y0 = p.y + mid, y1 = to.y + mid;
      // Up to the sign, or to the move where there is none.
      const bare = !outline && markOf(progress.get(c)!, to.open) === 'new';
      const end = to.x + (outline ? 6 : bare ? 21 : 5);
      const r = Math.min(BEND, Math.max(1, end - trunk));
      // One stroke from move to move. Where it starts, the row it comes from lies on top of it.
      const d = y0 === y1 ? `M${p.x + 8} ${y0}H${end}` : `M${outline ? `${trunk} ${y0 + 9}` : `${p.x + 8} ${y0}H${trunk}`}V${y1 - r}Q${trunk} ${y1} ${trunk + r} ${y1}H${end}`;
      wires[onPath.has(c) ? 'path' : progress.get(c)!.state] += d;
    }
  }

  // A click on a button inside a row must not take the keyboard away from the tree.
  const keepFocus = (e: MouseEvent) => {
    if (!(e.target as Element).closest('button')) return;
    e.preventDefault();
    e.currentTarget.closest<HTMLElement>('[role=tree]')?.focus({ preventScroll: true });
  };

  return (
    <div ref={frame} className={cx(s.frame, outline && s.outline)} role="tree" tabIndex={0} aria-label={`${rep.name}: all moves`}
      aria-activedescendant={byId.has(selected) ? `${uid}${selected}` : undefined} onKeyDown={onKeyDown}>
      <div ref={canvas} role="none" className={s.canvas} onMouseDown={keepFocus} style={outline ? { height: layout.height } : { width: layout.width, height: layout.height, zoom }}>
        <svg className={s.wires} width={layout.width} height={layout.height} aria-hidden="true">
          {Object.entries(wires).map(([look, d]) => d && <path key={look} d={d} data-look={look} />)}
        </svg>
        {layout.items.map((p) => {
          const id = p.branch.id;
          // The chosen one is always there, because the tree points at it for the keyboard.
          if (!near(p.y, p.until) && id !== selected) return null;
          return (
            <Row key={id} id={`${uid}${id}`} rep={rep} item={p} progress={progress.get(id)!} selected={id === selected}
              path={id === selected ? 'end' : onPath.has(id) ? 'through' : ''} outline={outline} onSelect={onSelect} onFold={onFold} onGo={onGo} />
          );
        })}
      </div>
    </div>
  );
}

interface RowProps {
  id: string; rep: Repertoire; item: Placed; progress: BranchProgress; selected: boolean; /** Whether the way to the chosen branch ends here or goes on. */ path: '' | 'end' | 'through'; outline: boolean;
  onSelect: (id: string) => void; onFold: (id: string) => void; onGo: (nodeId: string) => void;
}
const same = (a: RowProps, b: RowProps) => (Object.keys(a) as (keyof RowProps)[]).every((k) => a[k] === b[k]
  || (k === 'item' && (Object.keys(a.item) as (keyof Placed)[]).every((i) => a.item[i] === b.item[i])));

/** One branch. While its lines pass by, it stays at the top of the map, so that the moves that lead to them can always be read. */
const Row = memo(function Row({ id, rep, item, progress, selected, path, outline, onSelect, onFold, onGo }: RowProps) {
  const { branch: b, open, x, y, width, until } = item;
  const { theirs, mine, rest } = parts(rep, b);
  const inside = b.children.length > 0;
  const mark = markOf(progress, open);
  const other = rep.color === 'white' ? 'black' : 'white';
  const tail = rest.length > 0 && (
    <span className={s.tail}>{rest.map((n, i) => (
      // The answer has just been given, so every second move from here on is the learner's.
      <span key={n.id} className={i % 2 ? s.own : undefined}>{inLine(n, outline && i === 0)}</span>
    ))}</span>
  );
  return (
    <div role="none" className={s.span} style={{ left: x + (outline ? 0 : EDGE), top: y + (outline ? 0 : EDGE), width: outline ? width : open ? width + GAP / 2 : 'max-content', height: until - y }}>
      <div id={id} role="treeitem" aria-label={spoken(rep, b, progress, open ? progress.weakHere : progress.weak)} aria-level={b.depth + 1} aria-posinset={item.position} aria-setsize={item.siblings}
        aria-selected={selected} aria-expanded={inside ? open : undefined} className={s.item} data-look={progress.state} data-path={path || undefined} data-first={b.parentId === null || undefined} data-bare={(!outline && mark === 'new' && b.moves.length > 0) || undefined} onClick={() => onSelect(b.id)}>
        <span className={s.card}>
          <span className={s.moves}>
            {(outline || (mark !== 'new' && b.moves.length > 0)) && <span className={s.mark}><StateMark mark={mark} share={progress.share} /></span>}
            {!b.moves.length && <b>Start</b>}
            {(theirs || mine) && (
              <span className={s.tiles}>
                {theirs && <span className={s.tile} data-side={other}>{inLine(theirs, true)}{theirs.share !== undefined && <small>{percent(theirs.share)}</small>}</span>}
                {mine && <span className={cx(s.tile, s.mine)} data-side={rep.color}>{inLine(mine, !theirs)}</span>}
              </span>
            )}
            {!outline && tail}
          </span>
          {(b.chapter || (outline && tail)) && <span className={s.more}>{b.chapter && <b title={b.chapter}>{b.chapter}</b>}{outline && tail}</span>}
        </span>
        {inside && b.parentId !== null && (
          <button type="button" tabIndex={-1} className={cx(s.fold, open && s.folds)} aria-label={open ? 'Fold' : `Show ${count(b.lines, 'line')}`} title={open ? 'Fold' : `Show ${count(b.lines, 'line')}`} onClick={(e) => { e.stopPropagation(); onFold(b.id); }}>
            {open ? <Minus size={12} strokeWidth={2.4} /> : <><Plus size={12} strokeWidth={2.4} />{b.lines}</>}
          </button>
        )}
        {!outline && open && <i className={s.wire} />}
        {!inside && b.moves.length > 0 && <span className={s.no} title={`Line ${b.first + 1}`}>{b.first + 1}</span>}
        {b.joins && (
          <button type="button" tabIndex={-1} className={s.join} title={`${opponent(rep)} can also get there in line ${b.joins.line + 1}. The moves go on there.`} onClick={(e) => { e.stopPropagation(); onGo(b.joins!.nodeId); }}>
            <CornerDownRight size={13} aria-hidden="true" />{outline ? b.joins.line + 1 : `line ${b.joins.line + 1}`}
          </button>
        )}
      </div>
    </div>
  );
}, same);

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Scrolls the map as little as needed. An unfolded branch also shows where its ways on begin. */
function reveal(frame: HTMLElement, item: Placed, byId: Map<string, Placed>, zoom: number, first: boolean) {
  if (!frame.clientWidth || !frame.scrollTo) return;
  // All in the map's own numbers.
  const [w, h, scrollLeft, scrollTop] = [frame.clientWidth, frame.clientHeight, frame.scrollLeft, frame.scrollTop].map((n) => n / zoom) as [number, number, number, number];
  const end = item.y + ROW + NAME + 2 * EDGE;
  // An unfolded branch stays in sight by itself while its lines pass.
  const above = item.y < scrollTop && !(item.open && item.until > scrollTop + ROW);
  let top = scrollTop;
  if (above || end > scrollTop + h) top = first ? item.y - h / 3 : above ? item.y : end - h;
  const child = item.open ? byId.get(item.branch.children[0]!) : undefined;
  const right = 2 * EDGE + (child ? child.x + Math.min(child.width, 190) : item.x + Math.min(item.width, w - 4 * EDGE));
  let left = scrollLeft;
  if (right > left + w) left = right - w;
  if (item.x < left) left = item.x;
  if (left === scrollLeft && top === scrollTop) return;
  frame.scrollTo({ top: top * zoom, left: left * zoom, behavior: first || calm() || Math.abs(top - scrollTop) > h ? 'auto' : 'smooth' });
}

/** What the phone's menu and the panel about the chosen move cover. */
const COVERED = 170;
function revealInPage(canvas: HTMLElement, item: Placed, first: boolean) {
  const top = canvas.getBoundingClientRect().top + item.y;
  if (!item.branch.parentId || (top > 8 && top + 70 < innerHeight - COVERED)) return;
  window.scrollBy({ top: first || top <= 8 ? top - innerHeight / 4 : top + 70 - innerHeight + COVERED, behavior: first || calm() ? 'auto' : 'smooth' });
}
