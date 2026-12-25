import { addLine, createRepertoire, saveChapter } from '@/domain/tree';
import type { Color, Line, Repertoire } from '@/domain/types';
import { getLines } from '@/store';
import { nodeCardKey, review, type Cards } from '@/train';

/** A made-up repertoire from lines like "e4 d6 d4 Nf6", for tests. */
export const make = (id: string, color: Color, ...lines: string[]): Repertoire =>
  lines.reduce((rep, l) => addLine(rep, 'root', l.split(' ')).rep, createRepertoire({ id, name: id, color }));

/** Adds a chapter that starts after these moves. */
export const chapter = (rep: Repertoire, id: string, moves: string): Repertoire =>
  saveChapter(rep, { id, opening: 'x', name: id, nodeId: addLine(rep, 'root', moves.split(' ')).id, summary: '', plans: [] });

export const lineOf = (rep: Repertoire, moves: string): Line => getLines(rep, 4).find((l) => l.sans.join(' ') === moves)!;

/** Cards as if these lines were finished. */
export const learn = (rep: Repertoire, lines: Line[] = getLines(rep, 4)): Cards => Object.fromEntries(lines.flatMap((l) => l.decisions).map((d) => {
  const key = nodeCardKey(rep, rep.nodes[d]!);
  return [key, review(undefined, key, rep.id, 'good', 0)];
}));

/** The same numbers every time (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
