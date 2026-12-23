import type { RepNode, Repertoire } from './types';

/** The shipped opening this repertoire is, or was copied from. Its moves and notes don't leave the app: only what the user added does. */
export const basedOn = (rep: Repertoire): string | undefined => rep.base ?? (rep.source === 'bundled' ? rep.id : undefined);

/** Whether there is anything to write to a PGN file. */
export const hasOwnMoves = (rep: Repertoire): boolean => !basedOn(rep) || Object.values(rep.nodes).some((n) => n.custom);

/** The moves the user added to a shipped opening, with the bare moves that lead to them. A repertoire of their own comes back whole. */
export function ownMoves(rep: Repertoire): Repertoire {
  if (!basedOn(rep)) return rep;
  const nodes: Record<string, RepNode> = {};
  const keep = (id: string) => {
    if (nodes[id]) return;
    const n = rep.nodes[id]!;
    nodes[id] = n.custom ? { ...n, children: [], transposesTo: undefined }
      : { id, parentId: n.parentId, san: n.san, uci: n.uci, fen: n.fen, ply: n.ply, level: 1, children: [] };
    if (n.parentId === null) return;
    keep(n.parentId);
    nodes[n.parentId]!.children.push(id);
  };
  keep(rep.rootId);
  for (const n of Object.values(rep.nodes)) if (n.custom) keep(n.id);
  return { ...rep, nodes, description: '', openings: [], chapters: [] };
}

/** What a backup holds of a changed shipped opening: what the user changed or added, to put back onto the opening later. */
export interface Changes extends Omit<Repertoire, 'nodes'> {
  base: string;
  /** Whole for a move the user added. For a shipped one only what is different, with null for what was taken away. */
  nodes: Record<string, Partial<{ [K in keyof RepNode]: RepNode[K] | null }>>;
  /** Chapters that the user removed. The ones in `chapters` are new or changed. */
  dropped: string[];
}

export function changesOf(rep: Repertoire, base: Repertoire): Changes {
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const nodes: Changes['nodes'] = {};
  for (const n of Object.values(rep.nodes)) {
    const old = base.nodes[n.id];
    if (n.custom || !old) { if (n.custom) nodes[n.id] = n; continue; }
    const changed = (['children', 'level', 'comment', 'shapes', 'nags'] as const).filter((k) => !same(n[k], old[k]));
    if (changed.length) nodes[n.id] = Object.fromEntries(changed.map((k) => [k, n[k] ?? null]));
  }
  const kept = new Set(rep.chapters.map((c) => c.id));
  return {
    ...rep, base: base.id, nodes, openings: [], dropped: base.chapters.filter((c) => !kept.has(c.id)).map((c) => c.id),
    chapters: rep.chapters.filter((c) => !same(c, base.chapters.find((b) => b.id === c.id))),
  };
}

/** The other way round. Moves that the opening no longer has are left out. */
export function withChanges({ dropped, ...changes }: Changes, base: Repertoire): Repertoire {
  const at = (id: string): RepNode | undefined => {
    const own = changes.nodes[id];
    if (!base.nodes[id]) return own?.fen ? (own as RepNode) : undefined;
    return own ? { ...base.nodes[id], ...Object.fromEntries(Object.entries(own).map(([k, v]) => [k, v ?? undefined])) } : base.nodes[id];
  };
  const nodes: Record<string, RepNode> = {};
  const todo = [base.rootId];
  while (todo.length) {
    const n = at(todo.pop()!)!;
    const children = n.children.filter((c) => at(c)?.parentId === n.id && !nodes[c]);
    nodes[n.id] = { ...n, children };
    todo.push(...children);
  }
  const changed = new Map(changes.chapters.map((c) => [c.id, c]));
  const shipped = base.chapters.filter((c) => !dropped.includes(c.id)).map((c) => changed.get(c.id) ?? c);
  const added = changes.chapters.filter((c) => !base.chapters.some((b) => b.id === c.id));
  return { ...changes, rootId: base.rootId, nodes, openings: base.openings, chapters: [...shipped, ...added].filter((c) => nodes[c.nodeId]) };
}
