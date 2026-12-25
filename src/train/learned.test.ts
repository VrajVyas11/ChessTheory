import { expect, it } from 'vitest';
import { addLine, createRepertoire, linesOf } from '@/domain/tree';
import type { Line, Repertoire } from '@/domain/types';
import { learnedLines, sharedMoves } from './learned';
import { reviewRuns } from './runs';
import { nodeCardKey, review, type Cards } from './srs';

const make = (...lines: string[][]) => lines.reduce((rep, moves) => addLine(rep, 'root', moves).rep, createRepertoire({ id: 'test', name: '', color: 'black' }));
const learn = (rep: Repertoire, lines: Line[]): Cards => Object.fromEntries(lines.flatMap((l) => l.decisions).map((d) => {
  const key = nodeCardKey(rep, rep.nodes[d]!);
  return [key, review(undefined, key, rep.id, 'good', 0)];
}));
const sans = (lines: Line[]) => lines.map((l) => l.sans.join(' '));

it('keeps only lines whose every move was played from memory', () => {
  const rep = make(['e4', 'd6', 'd4', 'Nf6'], ['e4', 'd6', 'Nc3', 'e5']);
  const lines = linesOf(rep);
  expect(learnedLines(rep, [lines], {})).toEqual([]);
  expect(sans(learnedLines(rep, [lines], learn(rep, [lines[1]!])))).toEqual(['e4 d6 Nc3 e5']);
  expect(sharedMoves(lines[0], lines[1])).toBe(2);
  expect(sharedMoves(undefined, lines[1])).toBe(0);
});

it('counts a line finished at a lower level, and drops it once the longer one is finished too', () => {
  const made = make(['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6']);
  const rep = { ...made, nodes: Object.fromEntries(Object.values(made.nodes).map((n) => [n.id, { ...n, level: n.ply > 4 ? 4 as const : 1 as const }])) };
  const levels = [linesOf(rep, 1), linesOf(rep, 4)];
  expect(sans(learnedLines(rep, levels, learn(rep, levels[0]!)))).toEqual(['e4 d6 d4 Nf6']);
  expect(sans(learnedLines(rep, levels, learn(rep, levels[1]!)))).toEqual(['e4 d6 d4 Nf6 Nc3 g6']);
});

it('reviews lines in tree order, so similar ones follow each other', () => {
  const rep = make(['e4', 'd6', 'd4', 'Nf6'], ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7'], ['d4', 'Nf6', 'c4', 'g6', 'Nf3', 'Bg7']);
  const lines = linesOf(rep);
  const at = reviewRuns(rep, lines, learn(rep, lines), 10, 1e13).map((r) => lines.indexOf(r.line));
  expect(at).toEqual([0, 1, 2]);
});
