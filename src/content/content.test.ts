import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { positionKey, turnOf } from '@/domain/chess';
import { linesOf } from '@/domain/tree';
import type { Level } from '@/domain/types';
import { BUNDLED_ID, CATALOGUE, isShipped, loadShipped } from './index';

describe('the catalogue', () => {
  it('offers ten or more openings for each colour', () => {
    for (const color of ['white', 'black']) expect(CATALOGUE.filter((o) => o.color === color).length).toBeGreaterThanOrEqual(10);
    expect(new Set(CATALOGUE.map((o) => o.id)).size).toBe(CATALOGUE.length);
    expect(new Set(CATALOGUE.map((o) => o.name)).size).toBe(CATALOGUE.length);
    expect(isShipped(BUNDLED_ID)).toBe(true);
    expect(isShipped('toString')).toBe(false);
  });

  it('refuses an opening that does not exist', async () => {
    await expect(loadShipped('../secret')).rejects.toThrow('no opening');
  });
});

describe.each(CATALOGUE.map((o) => [o.id, o] as const))('%s', (id, entry) => {
  it('matches its entry in the catalogue', async () => {
    const rep = await loadShipped(id);
    expect(rep).toMatchObject({ id, color: entry.color, name: entry.name, source: 'bundled' });
    expect(rep.chapters).toHaveLength(entry.chapters);
    expect(linesOf(rep, 4)).toHaveLength(entry.lines);
    const board = new Chess();
    entry.moves.forEach((m) => board.move(m));
    expect(positionKey(board.fen())).toBe(positionKey(entry.fen));
    expect(Object.values(rep.nodes).some((n) => positionKey(n.fen) === positionKey(entry.fen))).toBe(true);
  });

  it('has only legal moves and one answer to each position', async () => {
    const rep = await loadShipped(id);
    const answers = new Map<string, string>();
    for (const n of Object.values(rep.nodes)) {
      if (n.children.length === 0) continue;
      const legal = new Set(new Chess(n.fen).moves({ verbose: true }).map((m) => m.lan));
      for (const c of n.children) expect(legal.has(rep.nodes[c]!.uci), rep.nodes[c]!.uci + ' in ' + n.fen).toBe(true);
      if (turnOf(n.fen) !== rep.color) continue;
      expect(n.children, n.fen).toHaveLength(1);
      const move = rep.nodes[n.children[0]!]!.uci;
      expect(answers.get(positionKey(n.fen)) ?? move, n.fen).toBe(move);
      answers.set(positionKey(n.fen), move);
    }
  });

  it.runIf(id === BUNDLED_ID)('goes on to move 12 or later in every line, at every level', async () => {
    const rep = await loadShipped(id);
    for (const level of [1, 2, 3, 4] as Level[]) for (const l of linesOf(rep, level)) expect(l.sans.length, l.sans.join(' ')).toBeGreaterThanOrEqual(24);
  });

  it.each([1, 2, 3, 4] as Level[])('takes every line at level %i well past the first moves', async (level) => {
    const rep = await loadShipped(id);
    const lines = linesOf(rep, level);
    expect(lines.length).toBeGreaterThan(5);
    const used = new Set(lines.map((l) => l.chapterId));
    for (const c of rep.chapters) expect(used.has(c.id), c.name).toBe(true);
    for (const l of lines) {
      const last = rep.nodes[l.nodeIds.at(-1)!]!;
      const over = new Chess(last.fen).isGameOver();
      if (!over) expect(l.sans.length, l.sans.join(' ')).toBeGreaterThanOrEqual(18);
    }
  });
});
