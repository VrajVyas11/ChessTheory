import { childrenOf, isOurTurn, subtreeIds } from '@/domain/tree';
import type { RepNode, Repertoire } from '@/domain/types';

/** For each move: how many moves its branch holds (itself included) and how many lines end in it. */
export interface Branch { moves: number; lines: number }

const cache = new WeakMap<Repertoire, Map<string, Branch>>();
export function branches(rep: Repertoire): Map<string, Branch> {
  let out = cache.get(rep);
  if (out) return out;
  cache.set(rep, (out = new Map()));
  // Parents come first in this order, so going backwards meets every child before its parent.
  for (const id of subtreeIds(rep, rep.rootId).reverse()) {
    const sum: Branch = { moves: 1, lines: 0 };
    for (const c of childrenOf(rep, id)) {
      const b = out.get(c.id)!;
      sum.moves += b.moves;
      sum.lines += b.lines;
    }
    out.set(id, { ...sum, lines: sum.lines || 1 });
  }
  return out;
}

const covers = new WeakMap<Repertoire, Map<string, Set<string>>>();
/** The chapters met from each move on: its own when the move is a chapter's start, and every later one. */
export function chaptersFrom(rep: Repertoire): Map<string, Set<string>> {
  let out = covers.get(rep);
  if (out) return out;
  covers.set(rep, (out = new Map()));
  for (const chapter of rep.chapters) {
    for (let n = rep.nodes[chapter.nodeId]; n; n = n.parentId === null ? undefined : rep.nodes[n.parentId]) {
      const here = out.get(n.id);
      if (here) here.add(chapter.id); else out.set(n.id, new Set([chapter.id]));
    }
  }
  return out;
}

/** The first position from here on where the repertoire side must find a move. */
export function nextDecision(rep: Repertoire, node: RepNode): RepNode | null {
  for (let n: RepNode | undefined = node; n; n = rep.nodes[n.children[0] ?? '']) {
    if (n.children.length && isOurTurn(rep, n)) return n;
  }
  return null;
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
export const formatGames = (n: number): string => `${compact.format(n)} ${n === 1 ? 'game' : 'games'}`;
export const formatShare = (share: number): string => (share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
