import { describe, expect, it } from 'vitest';
import { playLine, START_FEN } from '@/domain/chess';
import { DEMO } from './demo';
import { fenBefore, fensOf } from './replay';
import { makeGame } from './testkit';

describe('replaying games', () => {
  it('reaches the same positions as the rules engine in real games', () => {
    for (const game of DEMO.games) expect(fensOf(game)).toEqual([START_FEN, ...playLine(START_FEN, game.ucis).map((p) => p.fen)]);
  });
  it('handles castling, en passant and promotion', () => {
    const game = makeGame('e4 a6 e5 d5 exd6 Nf6 dxc7 Nc6 cxd8=Q+ Kxd8 Nf3 Bg4 Be2 e6 O-O Bc5 a4 b5 axb5 Ke7 bxa6 Rhd8 a7 Kf8 h3 Rdb8 axb8=N');
    expect(game.ucis).toHaveLength(27);
    expect(fensOf(game)).toEqual([START_FEN, ...playLine(START_FEN, game.ucis).map((p) => p.fen)]);
    expect(fenBefore(game, 5)).toBe(fensOf(game)[4]);
  });
});
