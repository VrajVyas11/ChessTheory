import type { Branch, RepertoireMap } from './map';

/** Where things go. Numbers only, so that it can be tested without a browser. */
export interface Size { width: number; height: number; /** Holds a long stretch of moves, so it doesn't set the width of the columns. */ long?: boolean }
export interface Placed {
  branch: Branch;
  x: number;
  y: number;
  width: number;
  /** Where the last row inside the branch ends. */
  until: number;
  open: boolean;
  /** Its place among the branches that split off at the same move. */
  position: number;
  siblings: number;
}
export interface Layout { items: Placed[]; width: number; height: number }

/** Room between two columns, where the connecting lines turn. */
export const GAP = 16;

/**
 * The wide map. Every row is one line, read from left to right: a branch stands in the row of its first line, and the
 * other ways on follow below it. A usual branch is one column wide. A longer one takes half columns more, and moves only what
 * comes after it, so that one long line does not push the whole map apart.
 */
export function layoutMap(map: RepertoireMap, open: ReadonlySet<string>, size: (b: Branch) => Size): Layout {
  const placed: (Placed & { row: number; last: number })[] = [];
  const rows: number[] = [];
  const usual = [...open].flatMap((id) => {
    const b = map.branches.get(id);
    const s = b?.parentId != null && b.children.length ? size(b) : null;
    return s && !s.long ? [s.width] : [];
  });
  const half = (Math.max(100, ...usual) + GAP) / 2;
  const place = (id: string, x: number, row: number, position: number, siblings: number) => {
    const branch = map.branches.get(id)!;
    const isOpen = open.has(id) && branch.children.length > 0;
    const { width: own, height } = size(branch);
    const width = isOpen && branch.parentId !== null ? Math.ceil((own + GAP) / half) * half - GAP : own;
    const item = { branch, x, y: 0, width, until: 0, open: isOpen, position, siblings, row, last: row };
    placed.push(item);
    rows[row] = Math.max(rows[row] ?? 0, height);
    if (!isOpen) return;
    branch.children.forEach((c, i) => place(c, x + width + GAP, i ? rows.length : row, i + 1, branch.children.length));
    item.last = rows.length - 1;
  };
  place(map.rootId, 0, 0, 1, 1);

  const tops = sums(rows);
  let width = 0;
  for (const p of placed) {
    p.y = tops[p.row]!;
    p.until = tops[p.last + 1]!;
    width = Math.max(width, p.x + p.width);
  }
  return { items: placed, width, height: tops.at(-1)! };
}

/** The narrow map: one branch under the other, set in by `step` for every split. */
export function layoutOutline(map: RepertoireMap, open: ReadonlySet<string>, size: (b: Branch) => Size, room: number): Layout & { step: number } {
  const items: Placed[] = [];
  let y = 0;
  const place = (id: string, position: number, siblings: number) => {
    const branch = map.branches.get(id)!;
    const item: Placed = { branch, x: 0, y, width: 0, until: 0, open: open.has(id) && branch.children.length > 0, position, siblings };
    items.push(item);
    y += size(branch).height;
    if (item.open) branch.children.forEach((c, i) => place(c, i + 1, branch.children.length));
    item.until = y;
  };
  place(map.rootId, 1, 1);
  const deepest = Math.max(...items.map((i) => i.branch.depth));
  // Deep trees are set in less, so that the moves always fit.
  const step = Math.max(9, Math.min(18, Math.floor(room / 3 / Math.max(1, deepest))));
  for (const i of items) {
    i.x = i.branch.depth * step;
    i.width = Math.max(0, room - i.x);
  }
  return { items, width: room, height: y, step };
}

/** Where each one starts, and where the last one ends. */
function sums(sizes: number[]): number[] {
  const out = [0];
  for (const n of sizes) out.push(out.at(-1)! + n);
  return out;
}

/**
 * The branch an arrow key leads to, or null. Up and down go to what stands above and below, past everything inside the
 * branch; in an outline they go row by row. Left goes back towards the first move, right to the main way on.
 */
export function neighbour(items: Placed[], id: string, key: string, outline = false): string | null {
  const at = items.findIndex((i) => i.branch.id === id);
  if (at < 0) return null;
  const { branch, open } = items[at]!;
  const beside = (i: Placed) => outline || i.branch.depth <= branch.depth;
  switch (key) {
    case 'ArrowDown': return items.slice(at + 1).find(beside)?.branch.id ?? null;
    case 'ArrowUp': return items.slice(0, at).findLast((i) => i.y < items[at]!.y && beside(i))?.branch.id ?? null;
    case 'ArrowLeft': return branch.parentId;
    case 'ArrowRight': return open ? branch.children[0]! : null;
    case 'Home': return items[0]!.branch.id;
    case 'End': return items.at(-1)!.branch.id;
    default: return null;
  }
}

/** Width of a text in the app's font at 1px, close enough to make room for it. */
export function textWidth(text: string): number {
  let w = 0;
  for (const c of text) w += /[mwMWO%…]/.test(c) ? 0.92 : /[A-Z]/.test(c) ? 0.72 : /[ .,:'il1]/.test(c) ? 0.36 : 0.62;
  return w;
}
