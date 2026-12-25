import type { Line, Repertoire } from '@/domain/types';
import { nodeCardKey, type Cards } from './srs';

/** Every move the learner finds in this line has been played from memory at least once. */
export const isLearned = (rep: Repertoire, line: Line, cards: Cards): boolean =>
  line.decisions.length > 0 && line.decisions.every((d) => !!cards[nodeCardKey(rep, rep.nodes[d]!)]);

/**
 * The lines somebody has finished, in tree order. `levels` holds the lines of every level: a line learned at a lower level
 * counts although it goes on higher up. A line that is only the beginning of another finished one is left out.
 */
export function learnedLines(rep: Repertoire, levels: Line[][], cards: Cards): Line[] {
  const found = new Map<string, Line>();
  for (const line of levels.flat()) {
    const last = line.nodeIds.at(-1);
    if (!last || !isLearned(rep, line, cards)) continue;
    const held = found.get(line.id);
    if (!held || held.nodeIds.length < line.nodeIds.length) found.set(line.id, line);
  }
  const inside = new Set<string>();
  for (const line of found.values()) line.nodeIds.slice(0, -1).forEach((id) => inside.add(id));
  const place = new Map<string, number>();
  const walk = (id: string) => { place.set(id, place.size); rep.nodes[id]?.children.forEach(walk); };
  walk(rep.rootId);
  return [...found.values()].filter((l) => !inside.has(l.nodeIds.at(-1)!)).sort((a, b) => place.get(a.id)! - place.get(b.id)!);
}

/** How many of its first moves a line has in common with another. */
export function sharedMoves(a: Line | undefined, b: Line | undefined): number {
  let n = 0;
  while (a && b && a.nodeIds[n] !== undefined && a.nodeIds[n] === b.nodeIds[n]) n++;
  return n;
}
