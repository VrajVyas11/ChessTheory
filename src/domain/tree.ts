import { START_FEN, formatLine, play, positionKey, turnOf } from './chess';
import type { Chapter, Color, Level, Line, OpeningInfo, RepNode, Repertoire, Shapes } from './types';

/** Repertoires are immutable: every edit returns a new object and shares untouched nodes. */

/** Stable id from the path, so study progress survives content updates and re-imports. */
export function nodeId(parentId: string, uci: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  const s = `${parentId}/${uci}`;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function createRepertoire(input: {
  id: string; name: string; color: Color; description?: string; startFen?: string; now?: number;
}): Repertoire {
  const now = input.now ?? Date.now();
  const fen = input.startFen ?? START_FEN;
  const fullmove = Math.max(1, Number(fen.split(' ')[5]) || 1);
  const root: RepNode = { id: 'root', parentId: null, san: '', uci: '', fen, ply: (fullmove - 1) * 2 + (turnOf(fen) === 'black' ? 1 : 0), children: [], level: 1 };
  return {
    id: input.id, name: input.name, color: input.color, source: 'user', description: input.description ?? '',
    rootId: 'root', nodes: { root }, chapters: [], openings: [], createdAt: now, updatedAt: now,
  };
}

export const getNode = (rep: Repertoire, id: string): RepNode | undefined => rep.nodes[id];
export const childrenOf = (rep: Repertoire, id: string): RepNode[] =>
  (rep.nodes[id]?.children ?? []).flatMap((c) => rep.nodes[c] ?? []);

/** Nodes from the first move to `id` (root excluded). */
export function pathTo(rep: Repertoire, id: string): RepNode[] {
  const out: RepNode[] = [];
  for (let n = rep.nodes[id]; n && n.parentId !== null; n = rep.nodes[n.parentId]) out.push(n);
  return out.reverse();
}
export const sansTo = (rep: Repertoire, id: string): string[] => pathTo(rep, id).map((n) => n.san);
export function describePath(rep: Repertoire, id: string): string {
  const path = pathTo(rep, id);
  return formatLine(path.map((n) => n.san), path[0]?.ply ?? 1);
}

/** True when it is the repertoire side's turn in this position. */
export const isOurTurn = (rep: Repertoire, node: RepNode): boolean => turnOf(node.fen) === rep.color;

const touch = (rep: Repertoire, nodes: Record<string, RepNode>): Repertoire => ({
  ...rep, nodes, updatedAt: Date.now(), ...(rep.source === 'bundled' ? { edited: true } : {}),
});

/** Adds a move under `parentId`, or returns the existing child for that move. Null when illegal. */
export function addMove(
  rep: Repertoire, parentId: string, move: string, extra: Partial<RepNode> = {},
): { rep: Repertoire; id: string; added: boolean } | null {
  const parent = rep.nodes[parentId];
  if (!parent) return null;
  const made = play(parent.fen, move);
  if (!made) return null;
  const id = nodeId(parentId, made.uci);
  if (rep.nodes[id]) return { rep, id, added: false };
  const node: RepNode = {
    level: parent.level, custom: true, ...extra,
    id, parentId, san: made.san, uci: made.uci, fen: made.fen, ply: parent.ply + 1, children: [],
  };
  const { transposesTo: _continuesHere, ...openParent } = parent;
  const nodes = { ...rep.nodes, [id]: node, [parentId]: { ...openParent, children: [...parent.children, id] } };
  return { rep: touch(rep, nodes), id, added: true };
}

/** Adds a whole line and returns the id of its last legal move. */
export function addLine(rep: Repertoire, parentId: string, moves: readonly string[]): { rep: Repertoire; id: string; added: number } {
  let at = parentId;
  let added = 0;
  for (const m of moves) {
    const r = addMove(rep, at, m);
    if (!r) break;
    rep = r.rep;
    at = r.id;
    if (r.added) added++;
  }
  return { rep, id: at, added };
}

export function subtreeIds(rep: Repertoire, id: string): string[] {
  const out: string[] = [];
  const stack = [id];
  while (stack.length) {
    const n = rep.nodes[stack.pop()!];
    if (!n) continue;
    out.push(n.id);
    stack.push(...n.children);
  }
  return out;
}

/** Deletes a move and everything after it. The root cannot be deleted. */
export function removeNode(rep: Repertoire, id: string): Repertoire {
  const node = rep.nodes[id];
  if (!node || node.parentId === null) return rep;
  const gone = new Set(subtreeIds(rep, id));
  const nodes: Record<string, RepNode> = {};
  for (const n of Object.values(rep.nodes)) {
    if (gone.has(n.id)) continue;
    if (n.transposesTo && gone.has(n.transposesTo)) {
      const { transposesTo: _lost, ...rest } = n;
      nodes[n.id] = rest;
    } else nodes[n.id] = n;
  }
  const parent = nodes[node.parentId]!;
  nodes[parent.id] = { ...parent, children: parent.children.filter((c) => c !== id) };
  return { ...touch(rep, nodes), chapters: rep.chapters.filter((c) => !gone.has(c.nodeId)) };
}

/** Makes this move the main continuation of its parent. */
export function promote(rep: Repertoire, id: string): Repertoire {
  const node = rep.nodes[id];
  const parent = node?.parentId != null ? rep.nodes[node.parentId] : undefined;
  if (!parent || parent.children[0] === id) return rep;
  return touch(rep, { ...rep.nodes, [parent.id]: { ...parent, children: [id, ...parent.children.filter((c) => c !== id)] } });
}

export function annotate(
  rep: Repertoire, id: string, patch: { comment?: string; shapes?: Shapes; nags?: number[]; level?: Level },
): Repertoire {
  const node = rep.nodes[id];
  if (!node) return rep;
  return touch(rep, { ...rep.nodes, [id]: { ...node, ...patch } });
}

/** First node for each position. The bundled data keeps the continuation on that node. */
export function positionIndex(rep: Repertoire): Map<string, string> {
  const index = new Map<string, string>();
  for (const id of subtreeInOrder(rep)) {
    const n = rep.nodes[id]!;
    const k = positionKey(n.fen);
    const held = index.get(k);
    if (!held || (rep.nodes[held]!.children.length === 0 && n.children.length > 0)) index.set(k, id);
  }
  return index;
}

function subtreeInOrder(rep: Repertoire): string[] {
  const out: string[] = [];
  const walk = (id: string) => {
    const n = rep.nodes[id];
    if (!n) return;
    out.push(id);
    n.children.forEach(walk);
  };
  walk(rep.rootId);
  return out;
}

/** The moves the repertoire plays in this position, looking through transpositions. */
export function continuations(rep: Repertoire, node: RepNode, index: Map<string, string>): RepNode[] {
  if (node.children.length) return childrenOf(rep, node.id);
  const twin = index.get(positionKey(node.fen));
  return twin && twin !== node.id ? childrenOf(rep, twin) : [];
}

/**
 * Deepest chapter containing the node. A chapter that starts at the first position collects the lines
 * no other chapter claims, so a move that still leads to another chapter belongs to none yet.
 */
export function chapterOf(rep: Repertoire, id: string): Chapter | null {
  const byNode = new Map(rep.chapters.map((c) => [c.nodeId, c]));
  for (let n = rep.nodes[id]; n; n = n.parentId === null ? undefined : rep.nodes[n.parentId]) {
    const c = byNode.get(n.id);
    if (!c) continue;
    if (n.id !== rep.rootId) return c;
    const undecided = rep.chapters.some((o) => o.nodeId !== rep.rootId && (id === rep.rootId || pathTo(rep, o.nodeId).some((p) => p.id === id)));
    return undecided ? null : c;
  }
  return null;
}

/**
 * Every line at a level, in tree order. A line ends where the level's moves run out. One that reaches a position studied
 * elsewhere goes on there along the main moves, so that it doesn't stop in the middle of the opening.
 */
export function linesOf(rep: Repertoire, level: Level = 4): Line[] {
  const byNode = new Map(rep.chapters.map((c) => [c.nodeId, c.id]));
  const out: Line[] = [];
  const walk = (id: string, ids: string[], sans: string[], chapter: string | null) => {
    const n = rep.nodes[id]!;
    const here = byNode.get(id) ?? chapter;
    const kids = n.children.filter((c) => (rep.nodes[c]?.level ?? 9) <= level);
    if (kids.length === 0) {
      if (!ids.length) return;
      const rest = continued(rep, n, level);
      out.push(makeLine(rep, id, [...ids, ...rest.map((r) => r.id)], [...sans, ...rest.map((r) => r.san)], here));
      return;
    }
    for (const c of kids) walk(c, [...ids, c], [...sans, rep.nodes[c]!.san], here);
  };
  walk(rep.rootId, [], [], byNode.get(rep.rootId) ?? null);
  return out;
}

/** The main moves after the position that `node` transposes to. */
function continued(rep: Repertoire, node: RepNode, level: Level): RepNode[] {
  const out: RepNode[] = [];
  const seen = new Set<string>();
  let at = node.transposesTo ? rep.nodes[node.transposesTo] : undefined;
  while (at && !seen.has(at.id)) {
    seen.add(at.id);
    const next = childrenOf(rep, at.id).find((c) => c.level <= level);
    if (next) out.push(next);
    at = next?.transposesTo && !next.children.length ? rep.nodes[next.transposesTo] : next;
  }
  return out;
}

/** `id` is the line's last own move. Moves after it belong to the line it transposes to. */
function makeLine(rep: Repertoire, id: string, nodeIds: string[], sans: string[], chapterId: string | null): Line {
  const decisions = [rep.rootId, ...nodeIds.slice(0, -1)].filter((d) => isOurTurn(rep, rep.nodes[d]!));
  const level = nodeIds.reduce<Level>((l, id) => Math.max(l, rep.nodes[id]!.level) as Level, 1);
  return { id, nodeIds, sans, level, chapterId, decisions };
}

/** Merges `from` into `into`: new moves are added, existing notes are kept. */
export function mergeRepertoire(into: Repertoire, from: Repertoire): { rep: Repertoire; added: number } {
  if (positionKey(into.nodes[into.rootId]!.fen) !== positionKey(from.nodes[from.rootId]!.fen)) return { rep: into, added: 0 };
  const nodes = { ...into.nodes };
  let added = 0;
  let changed = false;
  const hasDrawing = (s?: Shapes) => s && (s.arrows.length || s.marks.length);
  const pending = [{ fromId: from.rootId, intoId: into.rootId }];
  while (pending.length) {
    const { fromId, intoId } = pending.pop()!;
    const held = nodes[intoId]!, incoming = from.nodes[fromId]!;
    const comment = held.comment ?? incoming.comment;
    const shapes = !hasDrawing(held.shapes) && hasDrawing(incoming.shapes) ? incoming.shapes : held.shapes;
    const nags = !held.nags?.length && incoming.nags?.length ? incoming.nags : held.nags;
    if (comment !== held.comment || shapes !== held.shapes || nags !== held.nags) {
      nodes[intoId] = { ...held, comment, shapes, nags };
      changed = true;
    }
    for (const c of childrenOf(from, fromId)) {
      const id = nodeId(intoId, c.uci);
      if (!nodes[id]) {
        const { transposesTo: _own, ...rest } = c;
        // The same position may come from a study that starts on a different move.
        const fen = held.fen === incoming.fen ? c.fen : play(held.fen, c.uci)?.fen ?? c.fen;
        nodes[id] = { ...rest, id, parentId: intoId, ply: held.ply + 1, fen, children: [], custom: true };
        const { transposesTo: _open, ...parent } = nodes[intoId]!;
        nodes[intoId] = { ...parent, children: [...parent.children, id] };
        added++;
      }
      pending.push({ fromId: c.id, intoId: id });
    }
  }
  return { rep: added || changed ? touch(into, nodes) : into, added };
}

export function saveChapter(rep: Repertoire, chapter: Chapter): Repertoire {
  if (!rep.nodes[chapter.nodeId]) return rep;
  const held = rep.chapters.some((c) => c.id === chapter.id);
  const chapters = held ? rep.chapters.map((c) => (c.id === chapter.id ? chapter : c)) : [...rep.chapters, chapter];
  return { ...touch(rep, rep.nodes), chapters };
}

export function removeChapter(rep: Repertoire, id: string): Repertoire {
  return { ...touch(rep, rep.nodes), chapters: rep.chapters.filter((c) => c.id !== id) };
}

/** Chapters to show in the course. A repertoire without any gets one covering everything. */
export function courseChapters(rep: Repertoire): Chapter[] {
  const held = courses.get(rep);
  if (held) return held;
  const all: Chapter = { id: 'all', opening: rep.id, name: rep.name, nodeId: rep.rootId, summary: rep.description, plans: [] };
  const list = !rep.chapters.length ? [all]
    : linesOf(rep).some((l) => l.chapterId === null) ? [...rep.chapters, { ...all, name: 'Other lines', summary: 'Lines that are not part of a chapter yet.' }]
    : rep.chapters;
  courses.set(rep, list);
  return list;
}
const courses = new WeakMap<Repertoire, Chapter[]>();

/** Openings to group chapters by; chapters of unknown openings fall under the repertoire itself. */
export function courseOpenings(rep: Repertoire): OpeningInfo[] {
  const known = new Set(rep.openings.map((o) => o.id));
  const loose = courseChapters(rep).some((c) => !known.has(c.opening));
  return loose ? [...rep.openings, { id: '', name: rep.openings.length ? 'Your chapters' : rep.name, tagline: '', about: rep.description }] : rep.openings;
}
