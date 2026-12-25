import { describe, expect, it } from 'vitest';
import type { EngineLine } from '@/analysis';
import { play } from '@/domain/chess';
import { compareMoves, material } from './compare';

const line = (cp: number, uci: string[] = []): EngineLine => ({ multipv: 1, cp, mate: null, depth: 14, pv: [], uci });
// Black has just answered 1. e4 e5 2. Nf3 with 2... Nc6.
const before = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
const now = play(before, 'Nc6')!.fen;
const after = (move: string, cp: number, uci?: string[]) => ({ fen: play(now, move)!.fen, line: line(cp, uci) });

describe('a guess next to the move of the game', () => {
  it('is as good when the chances hardly differ', () => {
    expect(compareMoves(before, after('Bc4', 25), after('Bb5', 40))).toMatchObject({ kind: 'good', pawns: 0.15 });
  });
  it('is a little weaker', () => {
    expect(compareMoves(before, after('a3', -30), after('Bb5', 40)).kind).toBe('weaker');
  });
  it('loses material only when the engine’s line does', () => {
    const real = after('Bb5', 40);
    expect(compareMoves(before, after('Nxe5', -300, ['c6e5', 'd2d4']), real)).toMatchObject({ kind: 'bad', why: 'material' });
    expect(compareMoves(before, after('h4', -300, ['d7d5']), real)).toEqual(expect.objectContaining({ kind: 'bad', why: undefined }));
  });
  it('allows mate, and gives no number of pawns then', () => {
    expect(compareMoves(before, after('g4', -9998), after('Bb5', 40))).toMatchObject({ kind: 'bad', why: 'mate', pawns: null });
  });
  it('sees a score from the side of Black', () => {
    const start = play(before, 'Nc6')!.fen;
    const e4 = play(start, 'Bb5')!.fen;
    const black = (move: string, cp: number) => ({ fen: play(e4, move)!.fen, line: line(cp) });
    expect(compareMoves(start, black('a6', 300), black('Nf6', 30)).kind).toBe('bad');
    expect(compareMoves(start, black('a6', 20), black('Nf6', 30)).kind).toBe('good');
  });
  it('counts pieces', () => {
    expect(material(before)).toBe(0);
    expect(material('4k3/8/8/8/8/8/P7/R3K2q w - - 0 1')).toBe(-3);
  });
});
