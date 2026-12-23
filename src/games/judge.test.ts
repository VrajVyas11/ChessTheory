import { describe, expect, it } from 'vitest';
import { accuracyOf, chanceFor, phaseOf, winChance } from './judge';

describe('judging moves', () => {
  it('uses Lichess\' winning chances', () => {
    expect(winChance(0)).toBe(50);
    expect(winChance(100)).toBeCloseTo(59.1, 1);
    expect(chanceFor('black', 100)).toBeCloseTo(40.9, 1);
    expect(winChance(10000)).toBe(winChance(1000));
  });
  it('gives full accuracy to a quiet game and less for errors, to the right player', () => {
    const quiet = Array<number>(41).fill(20);
    expect(accuracyOf(quiet, 'white')).toBeCloseTo(100, 0);
    const slip = quiet.map((cp, i) => (i >= 11 ? -400 : cp));
    expect(accuracyOf(slip, 'white')).toBeLessThan(90);
    expect(accuracyOf(slip, 'black')).toBeCloseTo(100, 0);
  });
  it('tells the phases apart by the pieces left', () => {
    expect(phaseOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1)).toBe('opening');
    expect(phaseOf('r1bq1rk1/ppp1npbp/3p1np1/3Pp3/2P1P3/2N2N2/PP2BPPP/R1BQ1RK1 w - - 1 9', 25)).toBe('middlegame');
    expect(phaseOf('8/5pk1/6p1/1p1R3p/p6P/P5P1/1r3PK1/8 w - - 0 40', 79)).toBe('endgame');
  });
});
