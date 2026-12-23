import { describe, expect, it } from 'vitest';
import { START_FEN, turnOf } from '@/domain/chess';
import { CATALOGUE, loadShipped } from '@/content';
import { parsePlacement } from '@/board/position';
import { shapesFor } from './notes';

const AFTER_D6 = 'rnbqkbnr/ppp1pppp/3p4/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

describe('shapesFor', () => {
  it("hides the mover's own next move while the opponent is to play", () => {
    expect(shapesFor(AFTER_D6, { arrows: [{ from: 'g8', to: 'f6', tone: 'plan' }], marks: [] })).toEqual({ arrows: [], marks: [] });
    expect(shapesFor(AFTER_D6, { arrows: [{ from: 'd2', to: 'd4', tone: 'plan' }], marks: [] }).arrows).toHaveLength(1);
  });

  it('marks what is attacked instead of drawing an arrow, and keeps hand-drawn arrows', () => {
    const fen = 'rnbqkb1r/ppp1pppp/3p1n2/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 1 3';
    const out = shapesFor(fen, { arrows: [{ from: 'f6', to: 'e4', tone: 'good' }, { from: 'g7', to: 'g6', tone: 'user' }], marks: [] });
    expect(out).toEqual({ arrows: [{ from: 'g7', to: 'g6', tone: 'user' }], marks: [{ square: 'e4', tone: 'good' }] });
    expect(shapesFor(START_FEN, { arrows: [], marks: [] })).toEqual({ arrows: [], marks: [] });
  });

  it.each(CATALOGUE.map((o) => o.id))('never points at a move for the side that has just played, anywhere in %s', async (id) => {
    const rep = await loadShipped(id);
    for (const node of Object.values(rep.nodes)) {
      const placed = parsePlacement(node.fen);
      const mover = turnOf(node.fen) === 'white' ? 'w' : 'b';
      if (!node.shapes) continue;
      for (const a of shapesFor(node.fen, node.shapes).arrows) expect(placed.get(a.from)?.[0]).toBe(mover);
    }
  });
});
