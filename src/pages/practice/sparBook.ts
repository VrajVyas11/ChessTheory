import { moveNumber, positionKey, turnOf, type Played } from '@/domain/chess';
import { chapterOf, childrenOf, continuations, courseChapters, pathTo } from '@/domain/tree';
import type { Level, RepNode, Repertoire } from '@/domain/types';

/** Keeps the opponent inside the chosen opening without forcing one move order. */
export function openingFilter(rep: Repertoire, opening: string | null): (n: RepNode) => boolean {
  if (!opening) return () => true;
  const inside = new Set<string>();
  for (const c of courseChapters(rep)) {
    if (c.opening !== opening) continue;
    pathTo(rep, c.nodeId).forEach((n) => inside.add(n.id));
  }
  return (n) => inside.has(n.id) || chapterOf(rep, n.id)?.opening === opening;
}

const LONGEST_TRUNK = 10;

/**
 * The moves every line of the opening begins with, such as 1.e4 c5 for the Sicilian. A rated game starts after them, because
 * a free opponent would often play something else and then the opening would never come up.
 */
export function trunkOf(rep: Repertoire, opening: string | null): RepNode[] {
  const allowed = openingFilter(rep, opening);
  const out: RepNode[] = [];
  for (let id = rep.rootId; out.length < LONGEST_TRUNK;) {
    const next = childrenOf(rep, id).filter(allowed);
    // One single line has no branches. Only its first moves are given then, so that there is something left to play.
    if (!next.length) return out.slice(0, 2);
    if (next.length > 1) break;
    out.push(next[0]!);
    id = next[0]!.id;
  }
  return out;
}

/** Who left the repertoire, or that it had no more moves. `at` is the index of the first move outside it. */
export type Left =
  | { by: 'you'; at: number; from: RepNode; right: RepNode }
  /** `answer` is the move when the repertoire has it after all, but at a higher level than the learner studies. */
  | { by: 'opponent'; at: number; answer?: RepNode }
  | { by: 'end'; at: number };

export interface Trail {
  /** Where the game is in the repertoire now, or null outside it. */
  node: RepNode | null;
  left: Left | null;
  /** The learner's moves that the repertoire has an answer for, and how many of them were right. */
  asked: number;
  right: number;
}

/** The moves the repertoire plays here at this level. */
export const bookMoves = (rep: Repertoire, node: RepNode, index: Map<string, string>, level: Level): RepNode[] =>
  continuations(rep, node, index).filter((n) => n.level <= level);

/** Follows a game through the repertoire, also where it comes back to it by another order of moves. The first `given` moves were not the learner's. */
export function followBook(rep: Repertoire, index: Map<string, string>, level: Level, moves: readonly Played[], given = 0): Trail {
  let node: RepNode | null = rep.nodes[rep.rootId]!;
  let left: Left | null = null;
  let asked = 0, right = 0;
  for (const [at, move] of moves.entries()) {
    const ours = turnOf(move.fen) !== rep.color;
    const book: RepNode[] = node ? bookMoves(rep, node, index, level) : [];
    let next: RepNode | null = null;
    if (node && book.length) {
      const found: RepNode | undefined = continuations(rep, node, index).find((n) => n.uci === move.uci);
      if (ours && at >= given) {
        asked++;
        if (found) right++;
        else if (left?.by !== 'you') left = { by: 'you', at, from: node, right: book[0]! };
      }
      if (found && (ours || found.level <= level)) next = found;
      else if (!ours) left ??= { by: 'opponent', at, answer: found };
    } else if (node) left ??= { by: 'end', at };
    if (!next) {
      const twin = rep.nodes[index.get(positionKey(move.fen)) ?? ''];
      if (twin && twin.level <= level && bookMoves(rep, twin, index, level).length) {
        next = twin;
        // The opponent only took another way. The learner's own slip stays one.
        if (left && left.by !== 'you') left = null;
      }
    }
    node = next;
  }
  return { node, left, asked, right };
}

/** "5.Nf3" or "5…Nf6" for the move at this index of the game. */
export const gameMove = (rep: Repertoire, at: number, san: string): string => `${moveNumber(rep.nodes[rep.rootId]!.ply + at + 1)}${san}`;
