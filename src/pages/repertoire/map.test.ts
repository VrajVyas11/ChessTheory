import type { Level, Repertoire } from '@/domain/types';
import { getLines } from '@/store';
import { nodeCardKey, review, type Cards } from '@/train';
import { idOf, PIRC, repertoireOf, withChapters } from './fixture';
import { GAP, layoutMap, layoutOutline, neighbour } from './layout';
import { branchAt, buildMap, keyMove, type RepertoireMap } from './map';
import { branchProgress } from './progress';

const mapOf = (rep: Repertoire, level: Level = 4) => buildMap(rep, getLines(rep, level), level);
const moves = (map: RepertoireMap, id: string) => map.branches.get(id)!.moves.map((m) => m.san).join(' ');
/** The tree as indented text. */
const drawn = (map: RepertoireMap) => [...map.branches.values()].map((b) => `${'  '.repeat(b.depth)}${b.moves.map((m) => m.san).join(' ')}`);
const all = (map: RepertoireMap) => new Set(map.branches.keys());
const size = () => ({ width: 100, height: 30 });

describe('the branches', () => {
  it('joins moves without a choice and splits where there is one', () => {
    const map = mapOf(repertoireOf('black', PIRC));
    expect(drawn(map)).toEqual(['', '  e4 d6 d4 Nf6', '    Nc3 g6', '      f4 Bg7', '      Be3 c6', '    Bd3 e5', '  d4 Nf6 c4 g6']);
    expect([...map.branches.values()].map((b) => [b.first, b.lines])).toEqual([[0, 4], [0, 3], [0, 2], [0, 1], [1, 1], [2, 1], [3, 1]]);
  });

  it('leaves out moves of higher levels', () => {
    const rep = repertoireOf('black', PIRC);
    const late = idOf(rep, 'e4 d6 d4 Nf6 Bd3');
    const nodes = { ...rep.nodes };
    for (const id of [late, idOf(rep, 'e4 d6 d4 Nf6 Bd3 e5')]) nodes[id] = { ...nodes[id]!, level: 3 };
    const map = mapOf({ ...rep, nodes }, 1);
    expect(drawn(map)).toEqual(['', '  e4 d6 d4 Nf6 Nc3 g6', '    f4 Bg7', '    Be3 c6', '  d4 Nf6 c4 g6']);
    // A link to a move of a higher level leads to the last move before it.
    expect(branchAt({ ...rep, nodes }, map, late).nodeId).toBe(idOf(rep, 'e4 d6 d4 Nf6'));
    expect(branchAt({ ...rep, nodes }, map, 'gone').nodeId).toBe('root');
  });

  it('stands for the own answer, also for White and with several own moves', () => {
    const black = repertoireOf('black', PIRC);
    const map = mapOf(black);
    expect(keyMove(black, map.branches.get(idOf(black, 'd4'))!)).toBe(idOf(black, 'd4 Nf6'));
    const white = repertoireOf('white', ['e4 e5 Nf3', 'e4 c5 Nf3', 'e4 c5 c3']);
    const own = mapOf(white);
    expect(drawn(own)).toEqual(['', '  e4', '    e5 Nf3', '    c5', '      Nf3', '      c3']);
    expect(keyMove(white, own.branches.get(idOf(white, 'e4'))!)).toBe(idOf(white, 'e4'));
    expect(keyMove(white, own.branches.get(idOf(white, 'e4 c5'))!)).toBe(idOf(white, 'e4 c5'));
    expect(keyMove(white, own.branches.get(idOf(white, 'e4 c5 c3'))!)).toBe(idOf(white, 'e4 c5 c3'));
  });

  it('starts from any position', () => {
    const rep = repertoireOf('white', ['Kd2 Kd7', 'Kd2 Ke7', 'Kf2 Kf7'], '4k3/8/8/8/8/8/4P3/4K3 w - - 0 30');
    expect(drawn(mapOf(rep))).toEqual(['', '  Kd2', '    Kd7', '    Ke7', '  Kf2 Kf7']);
  });

  it('says in which line a transposition goes on', () => {
    const rep = repertoireOf('black', ['e4 d6 d4 Nf6', 'd4 d6 e4']);
    const end = idOf(rep, 'd4 d6 e4'), there = idOf(rep, 'e4 d6 d4');
    const map = mapOf({ ...rep, nodes: { ...rep.nodes, [end]: { ...rep.nodes[end]!, transposesTo: there } } });
    expect(map.branches.get(idOf(rep, 'd4'))!.joins).toEqual({ nodeId: there, line: 0 });
  });

  it('puts chapter names where they begin, and the ones for the rest on the rest', () => {
    const rep = withChapters(repertoireOf('black', PIRC), { 'White avoids 3.Nc3': 'e4 d6', 'Austrian Attack: 4.f4': 'e4 d6 d4 Nf6 Nc3 g6 f4', 'Main line': 'e4 d6 d4 Nf6 Nc3', Other: '' });
    const map = mapOf(rep);
    const named = [...map.branches.values()].filter((b) => b.chapter).map((b) => [moves(map, b.id), b.chapter]);
    expect(named).toEqual([['Nc3 g6', 'Main line'], ['f4 Bg7', 'Austrian Attack'], ['Bd3 e5', 'White avoids 3.Nc3'], ['d4 Nf6 c4 g6', 'Other']]);
    expect(map.chapterAt.get('White avoids 3.Nc3')).toBe(idOf(rep, 'e4 d6 d4 Nf6 Bd3'));
  });
});

describe('the layout', () => {
  const rep = repertoireOf('black', PIRC);
  const map = mapOf(rep);
  const id = (line: string) => idOf(rep, line);
  const at = (layout: ReturnType<typeof layoutMap>, line: string) => layout.items.find((i) => i.branch.id === id(line))!;

  it('gives every line a row, with the main moves in the first', () => {
    const l = layoutMap(map, all(map), size);
    expect(l.height).toBe(4 * 30);
    expect(['e4', 'e4 d6 d4 Nf6 Nc3', 'e4 d6 d4 Nf6 Nc3 g6 f4'].map((m) => at(l, m).y)).toEqual([0, 0, 0]);
    expect([at(l, 'e4 d6 d4 Nf6 Nc3 g6 Be3').y, at(l, 'e4 d6 d4 Nf6 Bd3').y, at(l, 'd4').y]).toEqual([30, 60, 90]);
    expect(at(l, 'e4').until).toBe(90);
    expect(at(l, 'e4').x).toBe(100 + GAP);
  });

  it('hides what is folded', () => {
    const l = layoutMap(map, new Set(['root', id('e4')]), size);
    expect(l.items.map((i) => moves(map, i.branch.id))).toEqual(['', 'e4 d6 d4 Nf6', 'Nc3 g6', 'Bd3 e5', 'd4 Nf6 c4 g6']);
  });

  it('lets a long branch move only what comes after it, by half columns', () => {
    const long = (b: { id: string }) => (b.id === id('e4 d6 d4 Nf6 Nc3') ? { width: 130, height: 30, long: true } : { width: 100, height: 30 });
    const l = layoutMap(map, all(map), long);
    expect(at(l, 'e4 d6 d4 Nf6 Bd3').x).toBe(2 * (100 + GAP));
    expect(at(l, 'e4 d6 d4 Nf6 Nc3 g6 f4').x).toBe(3.5 * (100 + GAP));
  });

  it('sets branches under each other for a phone, inside the width there is', () => {
    const l = layoutOutline(map, all(map), size, 330);
    expect(l.items.map((i) => i.y)).toEqual([0, 30, 60, 90, 120, 150, 180]);
    expect(l.items.every((i) => i.x + i.width === 330)).toBe(true);
    expect(at(l, 'e4').until).toBe(180);
  });

  it('leads the arrow keys to what stands beside', () => {
    const { items } = layoutMap(map, all(map), size);
    const go = (from: string, key: string) => neighbour(items, id(from), key);
    expect(go('e4', 'ArrowRight')).toBe(id('e4 d6 d4 Nf6 Nc3'));
    expect(go('e4', 'ArrowDown')).toBe(id('d4'));
    expect(go('d4', 'ArrowUp')).toBe(id('e4'));
    expect(go('e4 d6 d4 Nf6 Nc3 g6 Be3', 'ArrowDown')).toBe(id('e4 d6 d4 Nf6 Bd3'));
    expect(go('e4 d6 d4 Nf6 Nc3 g6 f4', 'ArrowUp')).toBeNull();
    expect(go('e4 d6 d4 Nf6 Nc3 g6 Be3', 'ArrowLeft')).toBe(id('e4 d6 d4 Nf6 Nc3'));
    expect(neighbour(items, id('e4'), 'ArrowDown', true)).toBe(id('e4 d6 d4 Nf6 Nc3'));
  });
});

describe('how well a branch is known', () => {
  const rep = repertoireOf('black', PIRC);
  const lines = getLines(rep, 4);
  const map = buildMap(rep, lines, 4);
  const played = (list: [string, boolean][]): Cards => Object.fromEntries(list.map(([line, right]) => {
    const key = nodeCardKey(rep, rep.nodes[idOf(rep, line)]!);
    return [key, review(undefined, key, rep.id, right ? 'good' : 'again', 1)];
  }));
  const of = (cards: Cards, line: string) => branchProgress(rep, map, lines, cards).get(line ? idOf(rep, line) : 'root')!;

  it('is new without progress', () => {
    expect(of({}, '')).toMatchObject({ state: 'new', learned: 0, total: 4, weak: 0, share: 0 });
  });

  it('counts finished lines, and does not call a branch begun because the moves before it are known', () => {
    const cards = played([['e4', true], ['e4 d6 d4', true], ['e4 d6 d4 Nf6 Nc3', true], ['e4 d6 d4 Nf6 Nc3 g6 f4', true]]);
    expect(of(cards, 'e4 d6 d4 Nf6 Nc3 g6 f4')).toMatchObject({ state: 'learned', learned: 1, total: 1 });
    expect(of(cards, 'e4 d6 d4 Nf6 Nc3 g6 Be3')).toMatchObject({ state: 'new', learned: 0 });
    expect(of(cards, 'e4 d6 d4 Nf6 Nc3')).toMatchObject({ state: 'learning', learned: 1, total: 2 });
    expect(of(cards, 'd4').state).toBe('new');
  });

  it('counts weak moves in the branch they are in and in the ones around it', () => {
    const cards = played([['e4', true], ['e4 d6 d4 Nf6 Nc3', false]]);
    expect(of(cards, 'e4 d6 d4 Nf6 Nc3')).toMatchObject({ weakHere: 1, weak: 1 });
    expect(of(cards, 'e4')).toMatchObject({ weakHere: 0, weak: 1 });
    expect(of(cards, 'd4').weak).toBe(0);
  });
});
