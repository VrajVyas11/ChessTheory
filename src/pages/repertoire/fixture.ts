import { addLine, createRepertoire } from '@/domain/tree';
import type { Chapter, Color, Repertoire } from '@/domain/types';

/** Test data: a repertoire from lines like "e4 d6 d4 Nf6". The first of two lines is the main one. */
export function repertoireOf(color: Color, lines: string[], startFen?: string): Repertoire {
  let rep = createRepertoire({ id: 'test', name: 'Test lines', color, startFen, now: 1 });
  for (const line of lines) rep = addLine(rep, rep.rootId, line.split(' ')).rep;
  return rep;
}
export function idOf(rep: Repertoire, line: string): string {
  const { id, added } = addLine(rep, rep.rootId, line.split(' '));
  if (added) throw new Error(`Not in the repertoire: ${line}`);
  return id;
}
export const withChapters = (rep: Repertoire, chapters: Record<string, string>): Repertoire => ({
  ...rep,
  chapters: Object.entries(chapters).map(([name, line]): Chapter => ({ id: name, name, opening: 'x', nodeId: line ? idOf(rep, line) : rep.rootId, summary: '', plans: [] })),
});

/** Two first moves of White, a split on move 3, and a line that leads back into another one. */
export const PIRC = ['e4 d6 d4 Nf6 Nc3 g6 f4 Bg7', 'e4 d6 d4 Nf6 Nc3 g6 Be3 c6', 'e4 d6 d4 Nf6 Bd3 e5', 'd4 Nf6 c4 g6'];
