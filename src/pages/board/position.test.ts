import { START_FEN } from '@/domain/chess';
import { canCastle, edit, emptySetup, fenOf, problemOf, readFen, startSetup } from './position';
import { freshWork, keepWork, loadWork, readGame } from './work';
import { addLine, pathTo } from '@/domain/tree';

const of = (fen: string) => readFen(fen)!;

describe('reading and writing positions', () => {
  it.each([START_FEN, '8/8/8/4k3/8/8/4P3/4K3 b - - 12 60', 'rnbqkbnr/ppp1pppp/8/8/3pP3/5N2/PPPP1PPP/RNBQKB1R b KQkq e3 0 3', 'r3k2r/8/8/8/8/8/8/R3K2R w Kq - 3 20'])('keeps %s', (fen) => {
    expect(fenOf(of(fen))).toBe(fen);
  });

  it('fills in what is missing and drops what cannot be', () => {
    expect(fenOf(of('4k3/8/8/8/8/8/8/4K2R'))).toBe('4k3/8/8/8/8/8/8/4K2R w - - 0 1');
    expect(fenOf(of('4k3/8/8/8/8/8/8/4K2R w KQkq e6 0 1'))).toBe('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
  });

  it.each(['', 'hello', '1. e4 e5', '8/8/8/8 w - - 0 1', '9/8/8/8/8/8/8/8 w - - 0 1', 'x7/8/8/8/8/8/8/8 w - - 0 1', '4k3/8/8/8/8/8/8/4K3 z - - 0 1'])('does not take %j for a position', (text) => {
    expect(readFen(text)).toBeNull();
  });

  it('gives castling back when the king returns, and forgets en passant', () => {
    const away = edit(startSetup(), (p) => { p.delete('e1'); p.set('e3', 'wK'); });
    expect(fenOf(away)).toContain(' w kq ');
    expect(canCastle(away.placement, 'K')).toBe(false);
    expect(fenOf(edit(away, (p) => { p.delete('e3'); p.set('e1', 'wK'); }))).toBe(START_FEN);
    expect(edit(of('rnbqkbnr/ppp1pppp/8/8/3pP3/5N2/PPPP1PPP/RNBQKB1R b KQkq e3 0 3'), (p) => { p.delete('a2'); }).passant).toBe('-');
  });
});

describe('positions nobody can play from', () => {
  it.each([
    ['4k3/8/8/8/8/8/8/8 w - - 0 1', 'White needs a king.'],
    ['4K3/8/8/8/8/8/8/8 w - - 0 1', 'Black needs a king.'],
    ['4k3/8/8/8/8/8/8/K3K3 w - - 0 1', 'White can only have one king.'],
    ['4k2P/8/8/8/8/8/8/4K3 w - - 0 1', "A pawn can't stand on the first or the last row."],
    ['8/8/8/3kK3/8/8/8/8 w - - 0 1', "The kings can't stand next to each other."],
    ['4k3/pppppppp/p7/8/8/8/8/4K3 w - - 0 1', 'Black can have at most eight pawns.'],
    ['4k3/8/8/8/8/QQQQQQQQ/QQQQQQQQ/4K3 b - - 0 1', 'White can have at most sixteen pieces.'],
    ['4k3/8/8/8/8/8/8/K3R3 w - - 0 1', "Black is in check, so it has to be Black's move."],
    ['4k3/8/8/b7/8/8/8/4K2Q w - - 0 1', null],
    ['4k3/8/8/b7/8/8/4R3/4K3 w - - 0 1', 'Both kings are in check.'],
  ])('%s: %s', (fen, problem) => {
    expect(problemOf(of(fen))).toBe(problem);
  });

  it('starts from a board that needs both kings', () => {
    expect(problemOf(emptySetup())).toBe('White needs a king.');
    expect(problemOf(startSetup())).toBeNull();
  });
});

describe('what stays on the board', () => {
  beforeEach(() => localStorage.clear());

  it('comes back with its variations, its place and its side', () => {
    const start = freshWork('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'black');
    let tree = addLine(start.tree, 'root', ['e4', 'Kd7', 'e5']).rep;
    const side = addLine(tree, 'root', ['Kd2', 'Kd7']);
    tree = side.rep;
    keepWork({ ...start, tree, at: side.id });
    const back = loadWork();
    expect(back.orientation).toBe('black');
    expect(pathTo(back.tree, back.at).map((n) => n.san)).toEqual(['Kd2', 'Kd7']);
    expect(Object.keys(back.tree.nodes)).toHaveLength(6);
    expect(back.tree.nodes.root!.children.map((id) => back.tree.nodes[id]!.san)).toEqual(['e4', 'Kd2']);
  });

  it('keeps a position without moves, and starts fresh when the saved one is broken', () => {
    keepWork(freshWork('4k3/8/8/8/8/8/4P3/4K3 b - - 0 1'));
    expect(loadWork().tree.nodes.root!.fen).toBe('4k3/8/8/8/8/8/4P3/4K3 b - - 0 1');
    localStorage.setItem('chess-theory:analysis', '{"pgn":5}');
    expect(loadWork().tree.nodes.root!.fen).toBe(START_FEN);
  });

  it('reads a pasted game with variations, also from a set-up position', () => {
    const game = readGame('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *')!;
    expect(Object.values(game.tree.nodes).map((n) => n.san).sort()).toEqual(['', 'Nf3', 'Nf3', 'c5', 'e4', 'e5']);
    expect(readGame('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 Kd7 *')!.tree.nodes.root!.fen).toMatch(/^4k3/);
    expect(readGame('nothing here')).toBeNull();
  });
});
