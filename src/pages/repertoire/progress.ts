import type { Line, Repertoire } from '@/domain/types';
import { isLearned, isMissed, nodeCardKey, type Cards } from '@/train';
import type { Branch, RepertoireMap } from './map';

export type State = 'learned' | 'learning' | 'new';
export interface BranchProgress {
  state: State;
  /** Lines finished, of all lines in which there is something to find. */
  learned: number;
  total: number;
  /** Share of the moves to find that have been played from memory. */
  share: number;
  /** Positions answered wrong before: in the branch's own moves, and with everything after them. Two move orders to the same position count once. */
  weakHere: number;
  weak: number;
}

/** How well each branch is known. `lines` are the level's lines, as for `buildMap`. */
export function branchProgress(rep: Repertoire, map: RepertoireMap, lines: Line[], cards: Cards): Map<string, BranchProgress> {
  const known = new Map<string, boolean>();
  const isKnown = (id: string) => {
    let k = known.get(id);
    if (k === undefined) known.set(id, (k = !!cards[nodeCardKey(rep, rep.nodes[id]!)]));
    return k;
  };
  const weakIn = weakPlaces(rep, map, lines, cards);
  const out = new Map<string, BranchProgress>();

  const visit = (b: Branch, before: string | null): { seen: number; asked: number; weak: Set<string> } => {
    const own = b.parentId === null ? [b.id] : b.moves.map((m) => m.id);
    const line = lines[b.first];
    // A line that ends in a position studied elsewhere is finished only with the moves it borrows from there.
    const inside = b.children.length || !line ? new Set(own) : new Set([...own, ...line.nodeIds.slice(line.nodeIds.indexOf(line.id) + 1)]);
    const weak = new Set(weakIn.get(b.id));
    const weakHere = weak.size;
    let seen = 0, asked = 0, learned = 0, total = 0;
    for (const d of line?.decisions ?? []) {
      if (!inside.has(d)) continue;
      asked++;
      if (isKnown(d)) seen++;
    }
    const last = own.at(-1)!;
    for (const c of b.children) {
      const sum = visit(map.branches.get(c)!, last);
      const p = out.get(c)!;
      seen += sum.seen;
      asked += sum.asked;
      sum.weak.forEach((k) => weak.add(k));
      learned += p.learned;
      total += p.total;
    }
    if (!b.children.length && line?.decisions.length) {
      total = 1;
      learned = isLearned(rep, line, cards) ? 1 : 0;
    }
    // A branch with nothing to find in it is known when the move into it is.
    const begun = asked ? seen > 0 : !!before && isKnown(before);
    const state: State = total > 0 && learned === total ? 'learned' : begun ? 'learning' : 'new';
    out.set(b.id, { state, learned, total, share: asked ? seen / asked : 0, weakHere, weak: weak.size });
    return { seen, asked, weak };
  };
  visit(map.branches.get(map.rootId)!, null);
  return out;
}

/** The positions that went wrong and are not known since, by branch. */
function weakPlaces(rep: Repertoire, map: RepertoireMap, lines: Line[], cards: Cards): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const d of new Set(lines.flatMap((l) => l.decisions))) {
    const key = nodeCardKey(rep, rep.nodes[d]!);
    const home = isMissed(cards[key]) && map.home.get(d);
    if (home) out.set(home, (out.get(home) ?? new Set()).add(key));
  }
  return out;
}
