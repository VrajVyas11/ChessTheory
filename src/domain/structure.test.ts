import { describe, expect, it } from 'vitest';
import { commonStructures, structureOf } from './structure';
import { BOOK, type Advice, type Tips } from './structureBook';
import type { Color, Square } from './types';

/** The same position with the colours swapped. */
const turn = (fen: string): string => {
  const [board, side, castling] = fen.split(' ');
  const swap = (x: string) => x.replace(/[a-z]/gi, (c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()));
  return [board!.split('/').reverse().map(swap).join('/'), side === 'w' ? 'b' : 'w', swap(castling!), '-', '0', '1'].join(' ');
};
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');
const mirrored = (s: Square) => s[0]! + (9 - Number(s[1]));
const all = (fen: string, me: Color) => {
  const g = structureOf(fen, me)!;
  return [g.about, ...g.plans.map((x) => x.text), g.avoid, g.trades].join('\n');
};

const CARLSBAD = 'r1bq1rk1/pp1nbppp/2p2n2/3p2B1/3P4/2NBP3/PPQ1NPPP/R3K2R w KQ - 0 1';
const IQP = 'r1bq1rk1/pp3ppp/2n1pn2/8/1bBP4/2N2N2/PP3PPP/R1BQ1RK1 w - - 0 1';

describe('recognising a structure', () => {
  it.each<[string, string, Color]>([
    ['Isolated queen\'s pawn', IQP, 'white'],
    ['Isolated queen\'s pawn', IQP, 'black'],
    ['Carlsbad', CARLSBAD, 'white'],
    ['Hanging pawns', 'r1bq1rk1/p4ppp/1p2pn2/8/2PP4/5N2/P4PPP/R1BQ1RK1 w - - 0 1', 'white'],
    ['French pawn chain', 'r1b1kbnr/pp3ppp/1qn1p3/2ppP3/3P4/2P2N2/PP3PPP/RNBQKB1R w KQkq - 0 1', 'black'],
    ['Maróczy Bind', 'r1bq1rk1/pp2ppbp/2np1np1/8/2PNP3/2N1B3/PP2BPPP/R2Q1RK1 b - - 0 1', 'black'],
    ['Hedgehog', 'rn1qk2r/1b2bppp/pp1ppn2/8/2PNP3/2N3P1/PP3PBP/R1BQ1RK1 w kq - 0 1', 'black'],
    ['Scheveningen centre', 'r1bqk2r/pp2bppp/2nppn2/8/3NP3/2N1B3/PPP1BPPP/R2QK2R w KQkq - 0 1', 'white'],
    ['Sicilian centre with e5', 'rnbqkb1r/1p3ppp/p2p1n2/4p3/4P3/1NN5/PPP2PPP/R1BQKB1R b KQkq - 0 1', 'black'],
    ['Dragon', 'r1bq1rk1/pp2ppbp/2np1np1/8/3NP3/2N1BP2/PPPQ2PP/2KR1B1R b - - 0 1', 'black'],
    ['Closed King\'s Indian centre', 'r1bq1rk1/pppnnpbp/3p2p1/3Pp3/2P1P3/2N2N2/PP2BPPP/R1BQ1RK1 w - - 0 1', 'black'],
    ['Modern Benoni', 'rnbq1rk1/pp3pbp/3p1np1/2pP4/4P3/2N2N2/PP2BPPP/R1BQ1RK1 b - - 0 1', 'black'],
    ['Stonewall', 'rnbq1rk1/pp4pp/2pbpn2/3p1p2/2PP4/5NP1/PP2PPBP/RNBQ1RK1 w - - 0 1', 'black'],
    ['Broad pawn centre', 'rnbq1rk1/pp2ppbp/6p1/2p5/2BPP3/2P5/P3NPPP/R1BQK2R w KQ - 0 1', 'black'],
    ['Pirc and Modern centre', 'rnbq1rk1/ppp1ppbp/3p1np1/8/3PP3/2N2N2/PPP1BPPP/R1BQK2R w KQ - 0 1', 'black'],
    ['London and Colle triangle', 'rnbqk2r/pp3ppp/3bpn2/2pp4/3P1B2/2P1PN2/PP3PPP/RN1QKB1R w KQkq - 0 1', 'white'],
    ['Slav centre', 'rnbqkb1r/pp3ppp/2p1pn2/3p4/2PP4/2N1PN2/PP3PPP/R1BQKB1R b KQkq - 0 1', 'black'],
    ['Open centre', 'r1bq1rk1/ppp2ppp/2n2n2/2b5/2B5/2N2N2/PPP2PPP/R1BQ1RK1 w - - 0 1', 'white'],
    ['Exchange French centre', 'rnbqk2r/ppp2ppp/3b1n2/3p4/3P4/3B1N2/PPP2PPP/RNBQK2R w KQkq - 0 1', 'white'],
    ['Closed Sicilian', 'r1bqk1nr/pp2ppbp/2np2p1/2p5/4P3/2NP2P1/PPP2PBP/R1BQK1NR w KQkq - 0 1', 'black'],
    ['Berlin structure', 'r1bk1b1r/ppp2ppp/2p5/4Pn2/8/5N2/PPP2PPP/RNB2RK1 w - - 0 1', 'black'],
    ['Doubled c-pawns on c3 and c4', 'rnbq1rk1/pp1p1ppp/4pn2/2p5/2PP4/P1P1P3/5PPP/R1BQKBNR b KQ - 0 1', 'black'],
  ])('%s', (name, fen, me) => expect(structureOf(fen, me)!.name).toBe(name));

  it('works the same with the colours swapped, on the mirrored squares', () => {
    for (const fen of [IQP, CARLSBAD]) for (const me of ['white', 'black'] as const) {
      const one = structureOf(fen, me)!, two = structureOf(turn(fen), other(me))!;
      expect(two.key).toBe(one.key);
      expect(two.plans).toHaveLength(one.plans.length);
      const sort = (x: { to: Square; from: Square | null }[]) => x.map(({ to, from }) => `${from}${to}`).sort();
      const turned = (x: { to: Square; from: Square | null }[]) => sort(x.map(({ to, from }) => ({ to: mirrored(to), from: from && mirrored(from) })));
      expect(sort(two.breaks)).toEqual(turned(one.breaks));
      expect(sort(two.pieces)).toEqual(turned(one.pieces));
    }
    expect(structureOf(turn(CARLSBAD), 'black')!.name).toBe('Carlsbad, colours reversed');
  });

  it('gives the two sides different advice', () => {
    expect(all(CARLSBAD, 'white')).toContain('Minority attack: b4 and then b5 attack c6.');
    expect(all(CARLSBAD, 'black')).toContain('Put a knight on e4.');
    expect(all(IQP, 'white')).toContain('Avoid trades of minor pieces.');
    expect(all(IQP, 'black')).toContain('Block the pawn with a knight on d5.');
  });

  it('writes Black\'s own moves with dots', () => {
    const g = structureOf('r1bq1rk1/pppnnpbp/3p2p1/3Pp3/2P1P3/2N2N2/PP2BPPP/R1BQ1RK1 w - - 0 1', 'black')!;
    expect(g.plans[0]!.text).toBe('...f5 attacks e4 and starts your play on the kingside.');
    expect(g.breaks[0]).toEqual({ piece: 'pawn', from: 'f7', to: 'f5' });
  });
});

describe('leaving out what the position contradicts', () => {
  it('a pawn move that has been played or can no longer be', () => {
    const chain = (rows: string) => structureOf(`${rows} b kq - 0 1`, 'black')!;
    const before = chain('rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR');
    expect(before.breaks.map((x) => x.to)).toEqual(['c5', 'f6']);
    const after = chain('rnbqkbnr/pp3ppp/4p3/2ppP3/3P4/8/PPP2PPP/RNBQKBNR');
    expect(after.breaks.map((x) => x.to)).toEqual(['f6']);
    expect(after.plans.map((x) => x.text).join()).not.toContain('...c5');
  });
  it('a bishop that is gone', () => {
    const fen = (bishop: string) => `rn${bishop}qkbnr/ppp2ppp/4p3/3pP3/3P4/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 1`;
    expect(structureOf(fen('b'), 'black')!.trades).toContain('your light-squared bishop');
    expect(structureOf(fen('1'), 'black')!.trades ?? '').not.toContain('bishop');
  });
  it('an attack on a king that went the other way, or without queens', () => {
    const dragon = (white: string, black = 'r1bq1rk1') => all(`${black}/pp2ppbp/2np1np1/8/3NP3/2N1BP2/PPPQ2PP/${white} w - - 0 1`, 'white');
    expect(dragon('2KR1B1R')).toContain('h4 and h5');
    expect(dragon('R4RK1')).not.toContain('h4');
    expect(dragon('2KR1B1R', 'r1b2rk1')).not.toContain('h4');
  });
  it('a pawn storm in front of the learner\'s own king', () => {
    const fen = (rank: string) => `${rank}/ppp1ppbp/2np1np1/8/3PP3/2N2N2/PPP1BPPP/R1BQ1RK1 b - - 0 1`;
    expect(all(fen('r1bq1rk1'), 'black')).toContain('...b5');
    expect(all(fen('1kbrq2r'), 'black')).not.toContain('...b5');
  });
  it('a square that a pawn guards', () => {
    expect(structureOf(CARLSBAD, 'black')!.pieces.map((x) => x.to)).toContain('e4');
    expect(structureOf(CARLSBAD.replace('PPQ1NPPP', 'PPQ1N1PP').replace('2NBP3', '2NBPP2'), 'black')!.pieces.map((x) => x.to)).not.toContain('e4');
  });
  it('the usual advice about trades when a piece is missing', () => {
    expect(structureOf(IQP.replace('2n1pn2', '4pn2'), 'white')!.trades).toBe('You have more material, so trades help you.');
    expect(structureOf(IQP.replace('2n1pn2', '4pn2'), 'black')!.trades).toMatch(/less material/);
  });
});

describe('drawing the plan', () => {
  it('uses arrows for moves that can be made and marks for the rest', () => {
    const { shapes, pieces } = structureOf(IQP, 'white')!;
    expect(shapes.arrows).toContainEqual({ from: 'f3', to: 'e5', tone: 'plan' });
    expect(pieces.find((x) => x.to === 'e1')).toEqual({ piece: 'rook', to: 'e1', from: 'f1' });
    const men = new Set([...shapes.arrows.map((a) => a.to), ...shapes.marks.map((m) => m.square)]);
    expect(men.size).toBe(shapes.arrows.length + shapes.marks.length);
  });
});

describe('without a known structure', () => {
  it('states only what is on the board, or nothing', () => {
    const g = structureOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'white')!;
    expect(g.name).toBeNull();
    expect(g.plans[0]!.text).toBe('Finish developing: the knight on b1, the knight on g1, the bishop on c1 and the bishop on f1 are still at home.');
    expect(structureOf('6k1/5ppp/8/8/8/8/PPP2PPP/6K1 w - - 0 1', 'white')?.breaks ?? []).toEqual([]);
  });
});

describe('a group of positions', () => {
  it('finds the common structures and the advice most of them share', () => {
    const played = CARLSBAD.replace('PPQ1NPPP', 'P1Q1NPPP').replace('3P4', '1P1P4');
    const [first, ...rest] = commonStructures([CARLSBAD, CARLSBAD, played, IQP], 'white');
    expect(first).toMatchObject({ count: 3, guide: { name: 'Carlsbad' } });
    expect(first!.guide.plans[0]!.text).toContain('Minority attack');
    expect(rest.map((x) => x.guide.name)).toEqual(['Isolated queen\'s pawn']);
    expect(commonStructures([], 'white')).toEqual([]);
  });
});

describe('the book', () => {
  const texts = (tips: Tips) => [tips.plans, tips.avoid ?? [], tips.trades ?? []].flat().map((x: Advice) => (typeof x === 'string' ? x : x[1]));
  it('uses only what the reader understands, in plain sentences', () => {
    const token = /^\??(A|B|[a-h][1-8]|[+\-@!][a-h][1-8]|[xX][a-h][a-h][1-8]|[NBRQnbrq]:[a-h][1-8]|[Bb]=[a-h][1-8]|\|\|?[a-h])$/;
    for (const at of BOOK) for (const text of [at.name, at.about, ...texts(at.a), ...(at.b ? texts(at.b) : [])]) {
      for (const [, x] of text.matchAll(/\{([^}]*)\}/g)) expect(x, `${at.id}: ${text}`).toMatch(token);
      expect(text.replace(/\{[^}]*\}/g, ''), at.id).not.toMatch(/[{}!—]|\b[a-h][1-8]\b/);
      if (text !== at.name) expect(text, at.id).toMatch(/\.$/);
    }
  });
  it('has patterns and ids that make sense', () => {
    expect(new Set(BOOK.map((x) => x.id)).size).toBe(BOOK.length);
    for (const at of BOOK) for (const pattern of at.when) expect(pattern, at.id).toMatch(/^$|^( ?(([a-h][1-8]|-[a-h])\|?)+)+ : (([a-h][1-8]|-[a-h])\|?)+( (([a-h][1-8]|-[a-h])\|?)+)*$/);
  });
});
