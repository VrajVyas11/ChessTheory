import { describe, expect, it } from 'vitest';
import { CATALOGUE, loadShipped } from '@/content';
import { addLine, createRepertoire, linesOf, nodeId, saveChapter } from '@/domain/tree';
import type { Level } from '@/domain/types';
import { lineNames, shortChapter } from './lineNames';

const start = () => createRepertoire({ id: 'names', name: 'My Pirc', color: 'black' });

describe('line names', () => {
  it('names a line by the choices that set it apart, not by the moves the learner must find', () => {
    let rep = addLine(start(), 'root', ['e4', 'd6', 'd4', 'Nf6', 'f3', 'e5']).rep;
    rep = addLine(rep, 'root', ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6']).rep;
    rep = addLine(rep, 'root', ['e4', 'd6', 'Nf3', 'Nf6']).rep;
    const names = lineNames(rep, linesOf(rep));
    expect([...names.values()].map((n) => n.full)).toEqual(['My Pirc: 2.d4 3.f3', 'My Pirc: 2.d4 3.Nc3', 'My Pirc: 2.Nf3']);
    expect([...[...names.values()][0]!.key]).toEqual([2, 4]);
  });

  it('includes the learner\'s own move only where the repertoire itself has two', () => {
    let rep = addLine(start(), 'root', ['e4', 'd6', 'd4', 'Nf6']).rep;
    rep = addLine(rep, 'root', ['e4', 'd6', 'd4', 'g6']).rep;
    expect([...lineNames(rep, linesOf(rep)).values()].map((n) => n.moves)).toEqual(['2…Nf6', '2…g6']);
  });

  it('names the only line of a chapter by the opponent\'s first move in it', () => {
    const { rep } = addLine(start(), 'root', ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6']);
    const nodeAt = nodeId(nodeId('root', 'e2e4'), 'd7d6');
    const chaptered = saveChapter(rep, { id: 'c', opening: 'x', name: 'Main line: 2.d4', nodeId: nodeAt, summary: '', plans: [] });
    const [name] = lineNames(chaptered, linesOf(chaptered)).values();
    expect(name).toMatchObject({ full: 'Main line: 2.d4', chapter: 'Main line', stem: 2 });
  });

  it('keeps long names short, and longer only where two would be the same', () => {
    let rep = start();
    for (const line of ['e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O', 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 e5 Nfd7', 'e4 d6 d4 Nf6 Nc3 g6 Be3 c6', 'e4 d6 d4 Nf6 f3 e5', 'e4 d6 Nc3 Nf6', 'd4 Nf6']) rep = addLine(rep, 'root', line.split(' ')).rep;
    expect([...lineNames(rep, linesOf(rep)).values()].map((n) => n.moves)).toEqual(['1.e4 … 4.f4 5.Nf3', '1.e4 … 4.f4 5.e5', '1.e4 … 3.Nc3 4.Be3', '1.e4 2.d4 3.f3', '1.e4 2.Nc3', '1.d4']);
  });

  it('drops a trailing move from chapter names and nothing else', () => {
    expect(['Austrian Attack: 4.f4', 'Fianchetto System: g3', 'Main line: the race', 'Averbakh and 5.Be2'].map(shortChapter))
      .toEqual(['Austrian Attack', 'Fianchetto System', 'Main line: the race', 'Averbakh and 5.Be2']);
  });

  const shipped = CATALOGUE.flatMap((o) => ([1, 2, 3, 4] as Level[]).map((level) => [o.id, level] as const));
  it.each(shipped)('gives every line of %s at level %i a short name that is unique in its chapter', async (id, level) => {
    const rep = await loadShipped(id);
    const lines = linesOf(rep, level);
    const names = lineNames(rep, lines);
    const seen = new Set<string>();
    for (const l of lines) {
      const name = names.get(l.id)!;
      const full = `${l.chapterId}|${name.moves}`;
      expect(seen.has(full), full).toBe(false);
      seen.add(full);
      expect(name.moves.length, name.full).toBeGreaterThan(0);
      expect(name.moves.length, name.full).toBeLessThanOrEqual(45);
      for (const i of name.key) expect(l.decisions, name.full).not.toContain(l.nodeIds[i - 1] ?? 'root');
    }
  });
});
