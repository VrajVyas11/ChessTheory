import { describe, expect, it } from 'vitest';
import { playLine } from '@/domain/chess';
import { classOf } from './classes';
import { compareWithBest } from './compare';
import { DEMO } from './demo';
import { fensOf } from './replay';
import { movesOf } from './summary';
import { makeGame } from './testkit';
import type { Game, MoveReview } from './types';

interface Case { moves: string; best: string; then?: string; cp?: [number, number]; mates?: [number, number]; over?: Partial<Game> }

/** The last of `moves` was played. The engine preferred the line `best`, and answers the move with `then`. */
function compare({ moves, best, then = '', cp = [40, 10], mates, over }: Case) {
  const game = makeGame(moves, { color: moves.split(' ').length % 2 ? 'white' : 'black', ...over });
  const ply = game.ucis.length;
  const fens = fensOf(game);
  const line = (fen: string, sans: string) => {
    const wanted = sans.split(' ').filter(Boolean);
    const played = playLine(fen, wanted);
    // A typo in a test line would otherwise go unnoticed.
    expect(played.map((p) => p.san)).toEqual(wanted);
    return played[0] ? { uci: played[0].uci, san: played[0].san, line: wanted } : null;
  };
  const review = { ply, before: cp[0], after: cp[1], best: line(fens[ply - 1]!, best), reply: line(fens[ply]!, then) } as unknown as MoveReview;
  return compareWithBest(game, review, { before: mates?.[0], after: mates?.[1] })!;
}

describe('why a sound move was not the best', () => {
  it('castling was possible', () => {
    const c = compare({ moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 h3', best: 'O-O Be7 Re1', then: 'Bc5 c3' });
    expect(c.why).toBe('O-O brings your king to safety first. The difference is small, about 0.3 pawns.');
    expect(c.hint).toBe('It was a good moment to castle. The difference is small, about 0.3 pawns.');
  });
  it('a pin', () => {
    expect(compare({ moves: 'd4 d5 c4 e6 Nc3 Nf6 e3', best: 'Bg5 Be7 e3 O-O', then: 'c5 Nf3' }).why).toMatch(/^The engine plays Bg5 first and e3 after it\./);
    expect(compare({ moves: 'd4 d5 c4 e6 Nc3 Nf6 a3', best: 'Bg5 Be7 e3 O-O', then: 'c5 e3' }).why).toMatch(/^Bg5 pins the knight on f6 to the queen\./);
  });
  it('a pawn that is lost', () => {
    const c = compare({ moves: 'e4 e5 Qh5 Nf6', best: 'Nc6 Bc4 g6 Qf3', then: 'Qxe5+ Be7 Nc3 Nc6', cp: [-30, 0] });
    expect(c.why).toBe('Nf6 lets your opponent win the pawn on e5 with Qxe5+. Nc6 avoids that. The difference is small, about 0.3 pawns.');
    expect(c.hint).not.toContain('Nc6');
  });
  it('does not say that a pawn is saved when it falls after the best move too', () => {
    const c = compare({ moves: 'e4 e5 Qh5 Nf6', best: 'd5 Qxe5+ Be7 a3 dxe4 a4', then: 'Qxe5+ Be7 Nc3 Nc6', cp: [-30, 0] });
    expect(c.why).not.toMatch(/win the pawn on e5|avoids/);
  });
  it('the right idea a move too early, and what happens then', () => {
    expect(compare({ moves: 'e4 e5 Nf3 d6 Bc4 Bg4', best: 'Nf6 d3 Bg4', then: 'h3 Bh5 c3', cp: [30, 70] })).toEqual({
      hint: 'The idea is right, but another move comes first. Played at once, Bg4 lets your opponent play h3, which attacks your bishop on g4. The difference is small, about 0.4 pawns.',
      why: 'The engine plays Nf6 first and Bg4 after it. Played at once, Bg4 lets your opponent play h3, which attacks your bishop on g4. The difference is small, about 0.4 pawns.',
    });
  });
  it('a trade the engine would not make, and a fight for the centre', () => {
    expect(compare({ moves: 'd4 Nf6 Bg5 d5 Bxf6', best: 'e3 e6 Nd2', then: 'exf6 e3' }).why).toMatch(/^Bxf6 trades a bishop for a knight\. e3 keeps the pieces on the board\./);
    expect(compare({ moves: 'e4 e5 Nf3 Nc6 a3', best: 'd4 exd4 Nxd4', then: 'Nf6 Nc3' }).why).toMatch(/^d4 challenges the pawn on e5\./);
  });
  it('only the size when the board shows no reason', () => {
    expect(compare({ moves: 'e4 e5 Nf3 Nc6 Be2 Nf6 d3 d5 Nbd2 Be7 h3', best: 'a3 a5', then: 'O-O', cp: [0, -60] }))
      .toEqual({ hint: 'There was a slightly better move. The difference is about 0.6 pawns.', why: 'a3 was a little better. The difference is about 0.6 pawns.' });
  });
  it('never claims a difference the engine does not see', () => {
    const c = compare({ moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 h3', best: 'O-O Be7', then: 'Bc5', cp: [20, 25] });
    expect(c.hint).toBe('It is about as strong as the engine\'s first choice.');
    expect(c.why).toBe('O-O brings your king to safety first. The engine sees almost no difference.');
  });
  it('a game that is decided, and mates', () => {
    const moves = 'e4 e5 Bc4 Nc6 Qh5 Nf6 a3';
    expect(compare({ moves, best: 'Qxf7#', then: 'Nxh5', cp: [10000, 700], mates: [1, 0] }).why).toBe('Qxf7# forces checkmate in 1.');
    expect(compare({ moves, best: 'Qxf7#', then: 'd6', cp: [10000, 10000], mates: [1, 2] }).hint).toBe('It still forces checkmate, in 3. There was one in 1.');
    expect(compare({ moves: 'e4 e5 Nf3 Nc6 h3', best: 'a3 a6', then: 'a6', cp: [900, 700] })).toMatchObject({ settled: true, hint: 'You have a winning position either way.' });
  });
  it('names the sides for moves that are not the user\'s', () => {
    expect(compare({ moves: 'e4 e5 Qh5 Nf6', best: 'Nc6 Bc4 g6 Qf3', then: 'Qxe5+ Be7 Nc3 Nc6', cp: [-30, 0], over: { color: 'white' } }).why).toMatch(/^Nf6 lets White win the pawn on e5/);
    expect(compare({ moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 h3', best: 'O-O Be7', then: 'Bc5', over: { foreign: true } }).why).toMatch(/^O-O brings White's king to safety/);
  });
  it('says nothing about the best move itself or a line that is not legal', () => {
    const game = makeGame('e4 e5');
    const m = { ply: 1, before: 0, after: 0, reply: null } as unknown as MoveReview;
    expect(compareWithBest(game, { ...m, best: { uci: 'e2e4', san: 'e4', line: ['e4'] } })).toBeNull();
    expect(compareWithBest(game, { ...m, best: { uci: 'a1a2', san: 'Ra2', line: ['Ra2'] } })).toBeNull();
  });
});

it('writes whole sentences for every good move of real games, and keeps the better move out of the hint', () => {
  let seen = 0;
  for (const game of DEMO.games) {
    const review = DEMO.reviews[game.id];
    for (const m of review ? movesOf(review) : []) {
      if (!['good', 'excellent'].includes(classOf(m))) continue;
      const said = compareWithBest(game, m, { before: review!.mates?.[m.ply - 1], after: review!.mates?.[m.ply] });
      if (!said) continue;
      seen++;
      for (const text of [said.hint, said.why]) expect(text, `${game.id} ${m.ply}`).not.toMatch(/undefined|null|NaN| {2}| [.,:]|\b(?:the|a|an|on|your)\.|[a-z]$/);
      if (m.reply?.san !== m.best.san) expect(said.hint.split(/[\s,.]+/)).not.toContain(m.best.san);
    }
  }
  expect(seen).toBeGreaterThan(80);
}, 60_000);
