import { describe, expect, it } from 'vitest';
import { START_FEN, destinations, formatLine, gameEnding, isPromotion, isSquare, play, playLine, positionKey, turnOf } from './chess';

describe('chess rules', () => {
  it('accepts SAN and UCI, rejects illegal moves and bad positions', () => {
    expect(play(START_FEN, 'e4')?.fen).toBe(play(START_FEN, 'e2e4')?.fen);
    expect(play(START_FEN, 'e5')).toBeNull();
    expect(play('broken', 'e4')).toBeNull();
    expect(destinations('broken').size).toBe(0);
    expect(turnOf(play(START_FEN, 'e4')!.fen)).toBe('black');
    expect(isSquare('a1')).toBe(true);
    expect(isSquare('a9')).toBe(false);
  });
  it('ends a game after a third repetition and after 50 moves without a capture or pawn move', () => {
    const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
    const fens = [START_FEN, ...playLine(START_FEN, [...shuffle, ...shuffle]).map((p) => p.fen)];
    expect(gameEnding(fens)).toBe('repetition');
    expect(gameEnding(fens.slice(0, -1))).toBeNull();
    const late = (clock: number) => `7k/8/8/8/8/8/R7/K7 w - - ${clock} 90`;
    expect(gameEnding([late(99)])).toBeNull();
    expect(gameEnding([late(99), play(late(99), 'Ra3')!.fen])).toBe('the 50-move rule');
    expect(gameEnding(['R5k1/5ppp/8/8/8/8/8/4K3 b - - 100 90'])).toBe('checkmate');
  });
  it('stops a line at an illegal move and formats black starts', () => {
    expect(playLine(START_FEN, ['e4', 'e5', 'e5', 'Nf3'])).toHaveLength(2);
    expect(formatLine(['d6', 'd4', 'Nf6'], 2)).toBe('1… d6 2. d4 Nf6');
  });
  it('keeps castling and en passant rights in position identity but ignores clocks', () => {
    expect(positionKey(START_FEN)).toBe(positionKey(START_FEN.replace('0 1', '30 20')));
    expect(positionKey(START_FEN)).not.toBe(positionKey(START_FEN.replace('KQkq', '-')));
  });
  it('handles promotion choices without duplicating destinations', () => {
    const fen = '7k/P7/8/8/8/8/8/7K w - - 0 1';
    expect(isPromotion(fen, 'a7', 'a8')).toBe(true);
    expect(destinations(fen).get('a7')).toEqual(['a8']);
    expect(play(fen, 'a7a8n')?.san).toBe('a8=N');
  });
});
