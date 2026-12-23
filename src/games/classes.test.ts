import { describe, expect, it } from 'vitest';
import { fensOf } from './replay';
import { classify, gradeOf, plainClass, sacrificeOf, type Ply } from './classes';
import type { Evaluation } from './evaluator';
import recorded from './fixtures/classes.json';
import { reviewGame } from './review';
import { classesOf } from './summary';
import { makeGame } from './testkit';
import { openingOf } from './theory';
import type { MoveClass } from './types';

const START = 'r1bq1rk1/ppp1npbp/3p1np1/3Pp3/2P1P3/2N2N2/PP2BPPP/R1BQ1RK1 w - - 1 9';
/** Score for White whose winning chance is this. */
const cpFor = (chance: number): number => Math.round(-Math.log(100 / chance - 1) / 0.00368208);
const look = (chance: number, uci: string, mate: number | null = null): Evaluation => ({ cp: mate ? Math.sign(mate) * 10000 : cpFor(chance), mate, depth: 14, line: [uci] });
const quiet = (over: Partial<Ply> = {}): Ply => ({
  fen: START, fenAfter: 'r1bq1rk1/ppp1npbp/3p1np1/3Pp3/2P1P3/2N2N1P/PP2BPP1/R1BQ1RK1 b - - 0 9', uci: 'h2h3',
  before: [look(55, 'b2b4'), look(54, 'f3e1')], after: look(55, 'f6d7'), previous: null, book: false, checked: true, ...over,
});

describe('classes by winning chances', () => {
  it.each([[0, 'excellent'], [1.9, 'excellent'], [3, 'good'], [4.9, 'good'], [7, 'inaccuracy'], [9.9, 'inaccuracy'], [15, 'mistake'], [19.9, 'mistake'], [25, 'blunder']] as [number, MoveClass][])(
    'a move that costs %d points is %s', (loss, cls) => expect(classify(quiet({ after: look(55 - loss, 'f6d7') })).cls).toBe(cls));
  it('the engine\'s choice is best whatever the search wobble', () => {
    expect(classify(quiet({ uci: 'b2b4', fenAfter: fenAfter(START, 'b2b4'), after: look(50, 'a7a5') }))).toMatchObject({ cls: 'best', loss: 0 });
  });
  it('blames nobody when the game is decided anyway', () => {
    expect(plainClass(quiet({ before: [look(97, 'b2b4')], after: look(91, 'f6d7') })).cls).toBe('good');
    expect(plainClass(quiet({ before: [look(7.5, 'b2b4')], after: look(1, 'f6d7') })).cls).toBe('good');
  });
  it('book covers small losses only', () => {
    expect(classify(quiet({ book: true, after: look(48, 'f6d7') })).cls).toBe('book');
    expect(classify(quiet({ book: true, after: look(20, 'f6d7') })).cls).toBe('blunder');
  });
  it('is a miss when the opponent just erred and the chance is gone, and a blunder when it ends up worse', () => {
    const erred = { uci: 'f6e4', captured: false, loss: 20 };
    const before = [look(75, 'b2b4'), look(60, 'f3e1')];
    expect(classify(quiet({ before, after: look(54, 'f6d7'), previous: erred })).cls).toBe('miss');
    expect(classify(quiet({ before, after: look(25, 'f6d7'), previous: erred })).cls).toBe('blunder');
    expect(classify(quiet({ before, after: look(54, 'f6d7') })).cls).toBe('blunder');
  });
  it('is a miss when a near mate is let go in a game that is not lost', () => {
    const before = [look(99, 'b2b4', 2), look(60, 'f3e1')];
    expect(classify(quiet({ before, after: look(95, 'f6d7') })).cls).toBe('miss');
    expect(classify(quiet({ before, after: look(99, 'f6d7', 3) })).cls).not.toBe('miss');
    expect(classify(quiet({ before, after: look(20, 'f6d7') })).cls).toBe('blunder');
  });
  it('a miss is something to practise, praise is not', () => {
    expect([gradeOf('miss', 12), gradeOf('miss', 30), gradeOf('brilliant', 0), gradeOf('book', 4)]).toEqual(['mistake', 'blunder', 'best', 'good']);
  });
  it('praises nothing without the long look', () => {
    const great = quiet({ uci: 'b2b4', fenAfter: fenAfter(START, 'b2b4'), before: [look(55, 'b2b4'), look(35, 'f3e1')] });
    expect(classify(great).cls).toBe('great');
    expect(classify({ ...great, checked: false }).cls).toBe('best');
    expect(classify({ ...great, before: [look(97, 'b2b4'), look(80, 'f3e1')], after: look(97, 'a7a5') }).cls).toBe('best');
    expect(classify({ ...great, previous: { uci: 'a5b4', captured: true, loss: 0 } }).cls).toBe('best');
  });
});

function fenAfter(fen: string, uci: string): string {
  const parts = fen.split(' ');
  expect([START, 'b2b4']).toEqual([fen, uci]);
  return `r1bq1rk1/ppp1npbp/3p1np1/3Pp3/1PP1P3/2N2N2/P3BPPP/R1BQ1RK1 b ${parts[2]} - 0 9`;
}

describe('sacrifices', () => {
  const after = (moves: string) => { const g = makeGame(moves); return { fen: fensOf(g).at(-2)!, uci: g.ucis.at(-1)! }; };
  const gives = (moves: string) => { const { fen, uci } = after(moves); return sacrificeOf(fen, uci)?.piece ?? null; };
  it('sees a piece given for a pawn, and a queen left to be taken', () => {
    expect(gives('e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 Nf3 Bb4 Bd3 O-O Bxh7+')).toBe('a bishop');
    expect(gives('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5')).toBe('a queen');
  });
  it('is not fooled by trades, protected pieces and recaptures', () => {
    expect(gives('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6')).toBeNull();
    expect(gives('e4 d5 exd5 Qxd5')).toBeNull();
    expect(gives('e4 e5 Nf3 Nc6 d4 exd4 Nxd4')).toBeNull();
    expect(gives('d4 d5 c4')).toBeNull();
    expect(gives('e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d3 Nf6 Qe2+ Qe7')).toBeNull();
  });
});

describe('praise in well-known games, with recorded engine answers', () => {
  const praised = async (name: string) => {
    const { moves, tape } = (recorded as unknown as { name: string; moves: string; tape: Record<string, Evaluation[]> }[]).find((c) => c.name === name)!;
    const game = makeGame(moves);
    const { plies } = await openingOf(game.ucis);
    const r = await reviewGame(game, async (fen, { nodes, count }) => tape[`${fen}|${nodes}|${count}`]!, { book: plies });
    const of = (cls: MoveClass) => [...classesOf(r)].filter(([, c]) => c === cls).map(([ply]) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'}${game.sans[ply - 1]}`);
    return { brilliant: of('brilliant'), great: of('great'), forced: of('forced') };
  };
  it('Byrne against Fischer, 1956: the knight and the queen sacrifice', async () => {
    const { brilliant } = await praised('century');
    expect(brilliant).toEqual(expect.arrayContaining(['11...Na4', '17...Be6']));
    expect(brilliant.length).toBeLessThanOrEqual(3);
  });
  it('the bishop sacrifice on h7 and the queen left behind in Légal\'s mate', async () => {
    expect((await praised('greek')).brilliant).toEqual(['7.Bxh7+']);
    expect((await praised('legal')).brilliant).toEqual(['5.Nxe5']);
  });
  it('Morphy at the opera: the queen sacrifice, but not the mate itself and not the forced reply', async () => {
    const r = await praised('opera');
    expect(r.brilliant).toEqual(['16.Qb8+']);
    expect(r.great).not.toContain('17.Rd8#');
    expect(r.forced).toEqual(['16...Nxb8']);
  });
  it('nothing brilliant in a game of trades and slips', async () => {
    expect((await praised('quiet')).brilliant).toEqual([]);
  });
});
