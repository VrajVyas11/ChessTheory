import { describe, expect, it } from 'vitest';
import { play, playLine } from '@/domain/chess';
import { explainSlip, swapped } from './causes';
import { DEMO } from './demo';
import type { Evaluation } from './evaluator';
import type { Game } from './types';

/** An empty slot shows as a double space, a space before a full stop, or a sentence that ends too early. */
const BROKEN = /undefined|null|NaN| {2}| [.,:]|\b(?:for|lost|won|new|the|a|an)\./;

interface Case { fen: string; played: string; best: string[]; then: string[]; cp?: [number, number]; mate?: [number | null, number | null]; clock?: { left: number; after: number; start: number } }

/** Move 11 of a game in which this position came up. */
function explain({ fen, played, best, then, cp = [0, -300], mate = [null, null], clock }: Case) {
  const fenAfter = play(fen, played)!.fen;
  const [first, second] = [playLine(fen, best), playLine(fenAfter, then)];
  // A typo in a test line would otherwise go unnoticed.
  expect([first.length, second.length]).toEqual([best.length, then.length]);
  const white = fen.split(' ')[1] === 'w';
  const ply = white ? 21 : 22;
  const ucis = Array<string>(ply).fill('a2a3').with(ply - 1, play(fen, played)!.uci);
  const clocks = Array<number | null>(ply).fill(null);
  if (clock) [clocks[ply - 3], clocks[ply - 1]] = [clock.left, clock.after];
  const game = { color: white ? 'white' : 'black', ucis, clocks, speed: 'blitz', clock: clock ? { start: clock.start, increment: 0 } : null } as unknown as Game;
  const evaluation = (i: 0 | 1, line: string[]): Evaluation => ({ cp: white ? cp[i] : -cp[i], mate: mate[i], depth: 12, line });
  const result = explainSlip({ game, ply, fen, fenAfter, before: evaluation(0, first.map((p) => p.uci)), after: evaluation(1, second.map((p) => p.uci)) });
  expect(result.why).not.toMatch(BROKEN);
  return result;
}

describe('why a move was bad', () => {
  it('a piece left where it can be taken', () => {
    expect(explain({ fen: 'rnbqkbnr/ppp1pppp/8/3p4/8/2N5/PPPPPPPP/R1BQKBNR w KQkq - 0 2', played: 'Ne4', best: ['d4'], then: ['dxe4'] }))
      .toEqual({ causes: ['hung-piece'], why: 'Ne4 leaves the knight undefended. dxe4 wins it. d4 kept everything covered.' });
  });
  it('a piece that was already under attack', () => {
    const r = explain({ fen: 'rnbqkbnr/pp2pppp/8/8/3p4/2N5/PPPPPPPP/R1BQKBNR w KQkq - 0 3', played: 'a3', best: ['Ne4'], then: ['dxc3', 'bxc3'] });
    expect(r.causes).toEqual(['hung-piece']);
    expect(r.why).toBe('The knight on c3 was already under attack, and a3 doesn\'t save it. dxc3 wins material. Ne4 kept everything covered.');
  });
  it('a bad trade', () => {
    const r = explain({ fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', played: 'Nxe5', best: ['Bb5'], then: ['Nxe5'] });
    expect(r).toEqual({ causes: ['bad-trade'], why: 'Nxe5 gives up the knight for a pawn, because Nxe5 takes back. Bb5 was better.' });
  });
  it('a free piece not taken', () => {
    const r = explain({ fen: 'rnb1kbnr/pppp1ppp/8/4p1q1/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 3', played: 'a3', best: ['Bxg5'], then: ['Qd8'], cp: [900, 0] });
    expect(r).toEqual({ causes: ['missed-capture'], why: 'The queen on g5 was free: Bxg5 just takes it. You played a3.' });
  });
  it('checkmate allowed and missed', () => {
    expect(explain({ fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', played: 'g4', best: ['e4'], then: ['Qh4#'], mate: [null, -1] }))
      .toEqual({ causes: ['allowed-mate'], why: 'g4 allows mate on the next move: Qh4#. e4 was better.' });
    expect(explain({ fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', played: 'Nc6', best: ['Qh4#'], then: ['e3'], mate: [-1, null], cp: [10000, 0] }))
      .toEqual({ causes: ['missed-mate'], why: 'Qh4# was mate. Nc6 let the king get away.' });
  });
  it('a weak back rank', () => {
    const r = explain({ fen: '4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', played: 'Rd7', best: ['h3'], then: ['Re1#'], mate: [null, -1] });
    expect(r.causes).toEqual(['back-rank']);
    expect(r.why).toBe('Rd7 allows mate on the next move: Re1#. Your king is shut in on the back rank by its own pawns. h3 was better.');
  });
  it('a fork', () => {
    const r = explain({ fen: 'r1bqkbnr/pppp1ppp/8/4p3/3nP3/2N5/PPPP1PPP/R1BQKB1R w KQkq - 0 5', played: 'Qg4', best: ['d3'], then: ['Nxc2+', 'Kd1', 'Nxa1'] });
    expect(r.causes[0]).toBe('fork');
    expect(r.why).toBe('Qg4 allows Nxc2+, which attacks your king on e1 and your rook on a1 at the same time. d3 was better.');
  });
  it('a pin', () => {
    const r = explain({ fen: 'r5k1/3p1ppp/8/8/4N3/8/PPP2PPP/R3K2R w KQ - 0 1', played: 'h3', best: ['O-O-O'], then: ['Re8', 'O-O-O', 'Rxe4'] });
    expect(r.causes[0]).toBe('pin');
    expect(r.why).toBe('h3 allows Re8, which pins your knight on e4 to the king. The knight then falls. O-O-O was better.');
  });
  it('a damaged king shelter, but only when the king really comes under attack', () => {
    const fen = 'r4rk1/ppp2ppp/2n5/8/7q/2N5/PPPQ1PPP/R4RK1 w - - 0 12';
    const r = explain({ fen, played: 'g3', best: ['h3'], then: ['Qh3', 'a3', 'Ne5', 'a4', 'Nf3+'] });
    expect(r).toEqual({ causes: ['king-safety'], why: 'g3 takes a pawn away from in front of your king, and Qh3 makes use of it. h3 was better.' });
    expect(explain({ fen, played: 'g3', best: ['h3'], then: ['Qh3', 'a3', 'Rad8'] }).causes).toEqual(['pawn-push']);
  });
  it('a pawn move that loses the pawn or gives up a square', () => {
    expect(explain({ fen: 'r1bqkbnr/pppp1ppp/2n5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3', played: 'e5', best: ['d4'], then: ['Nxe5'] }))
      .toEqual({ causes: ['pawn-push'], why: 'The pawn can\'t be held on e5: Nxe5 wins it. d4 was better.' });
    const r = explain({ fen: 'r4rk1/ppp2ppp/8/8/1n4Q1/8/PPP2PPP/R4RK1 w - - 0 12', played: 'c4', best: ['c3'], then: ['Nd3'] });
    expect(r).toEqual({ causes: ['pawn-push'], why: 'c4 stops guarding d3, and Nd3 uses that square at once. Pawns can\'t go back. c3 was better.' });
  });
  it('a retreat nobody asked for', () => {
    expect(explain({ fen: 'rnbqkbnr/ppp1pppp/8/3p4/8/2N5/PPPPPPPP/R1BQKBNR w KQkq - 0 2', played: 'Nb1', best: ['d4'], then: ['e5'], cp: [0, -80] }))
      .toEqual({ causes: ['passive'], why: 'Nb1 takes the knight backwards though nothing was threatening it. d4 fights for the centre instead.' });
  });
  it('a threat that was overlooked', () => {
    const r = explain({ fen: 'rnbqkb1r/pppp1ppp/5n2/8/4P3/2N5/PPP2PPP/R1BQKBNR b KQkq - 0 4', played: 'b6', best: ['Bb4'], then: ['e5', 'a6', 'exf6', 'Qxf6'] });
    expect(r).toEqual({ causes: ['missed-threat'], why: 'b6 overlooks e5, which attacks the knight on f6. A few moves later you have lost a knight for a pawn. Bb4 was better.' });
  });
  it('says "other" and only names facts when nothing is clear', () => {
    expect(explain({ fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', played: 'a3', best: ['e4'], then: ['e5'], cp: [40, -160] }))
      .toEqual({ causes: ['other'], why: 'After a3 e5, your winning chances fall from 54% to 36%. e4 was better.' });
  });
  it('adds the clock', () => {
    const base = { fen: 'rnbqkbnr/ppp1pppp/8/3p4/8/2N5/PPPPPPPP/R1BQKBNR w KQkq - 0 2', played: 'Ne4', best: ['d4'], then: ['dxe4'] };
    const short = explain({ ...base, clock: { left: 12, after: 9, start: 300 } });
    expect(short.causes).toEqual(['hung-piece', 'time-pressure']);
    expect(short.why).toMatch(/You had 12 seconds left\.$/);
    const fast = explain({ ...base, clock: { left: 200, after: 199, start: 300 } });
    expect(fast.causes).toEqual(['hung-piece', 'rushed']);
    expect(fast.why).toMatch(/You played it in 1 second with 3 minutes on the clock\.$/);
    expect(explain({ ...base, clock: { left: 200, after: 150, start: 300 } }).causes).toEqual(['hung-piece']);
  });
  it('tells what was given for what', () => {
    expect(swapped('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'w')).toBe('a rook');
    expect(swapped('2b1k3/8/8/8/8/8/8/R3K3 w - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'w')).toBe('a rook for a bishop');
    expect(swapped('2b1k3/pp6/8/8/8/8/8/1N2K3 b - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'b')).toBe('two pawns');
  });
});

describe('the sentences of recorded games', () => {
  const texts = Object.values(DEMO.reviews).flatMap((r) => r.moves).map((m) => m.why).filter(Boolean);
  it('are complete', () => {
    // The game whose sentence once read "you have won ."
    expect(DEMO.reviews['chesscom:190474352972']!.moves.find((m) => m.ply === 51)!.why).not.toBe('');
    expect(texts.length).toBeGreaterThan(10);
    for (const why of texts) {
      expect(why).not.toMatch(BROKEN);
      expect(why).toMatch(/^\S.*\.$/);
      expect(why).not.toMatch(/—|\bply\b|\bnode\b/);
    }
  });
});
