import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nodeCardKey, type Cards } from '@/train';
import { keepChoice, readChoice, sizeFor, sizesFor } from './choice';
import { chapter, learn, lineOf, make, seeded } from './fixture';
import { apart, pickLines, pickPositions, weight, type Round } from './pick';
import { exists, finishedLines, partsOf, poolOf } from './pool';

const A = 'e4 d6 d4 Nf6 Nc3 g6';
const B = 'e4 d6 d4 Nf6 Bd3 e5';
const C = 'd4 Nf6 c4 g6 Nc3 Bg7';
const D = 'c4 e5 Nc3 Nf6 g3 d5';
const rep = [['Pirc', 'e4 d6 d4 Nf6'], ['Indian', 'd4 Nf6 c4'], ['English', 'c4']].reduce((r, [id, moves]) => chapter(r, id!, moves!), make('mine', 'black', A, B, C, D));
const keyOf = (r: Round) => nodeCardKey(r.rep, r.rep.nodes[r.line.nodeIds[r.to - 2] ?? 'root']!);
const seeds = Array.from({ length: 40 }, (_, i) => i + 1);

describe('what can be asked', () => {
  it('holds finished lines, and each known position once', () => {
    const cards = learn(rep, [lineOf(rep, A), lineOf(rep, C)]);
    const pool = poolOf([rep], cards);
    expect(pool.lines.map((l) => l.line.sans.join(' '))).toEqual([A, C]);
    // Three moves in each line, none of them shared.
    expect(pool.places).toHaveLength(6);
    expect(new Set(pool.places.map((p) => p.key)).size).toBe(6);
    expect(pool.places.filter((p) => p.early)).toHaveLength(2);
    expect(poolOf([rep], {})).toEqual({ lines: [], places: [] });
  });

  it('keeps to a repertoire, a chapter or a branch', () => {
    const other = make('other', 'white', 'e4 e5 Nf3 Nc6 Bb5');
    const cards = { ...learn(rep), ...learn(other) };
    const names = (scope: Parameters<typeof poolOf>[2]) => poolOf([rep, other], cards, scope).lines.map((l) => l.line.sans.join(' '));
    expect(names({})).toHaveLength(5);
    expect(names({ rep: 'other' })).toEqual(['e4 e5 Nf3 Nc6 Bb5']);
    expect(names({ rep: 'mine', chapter: 'Pirc' })).toEqual([A, B]);
    const node = lineOf(rep, B).nodeIds[4]!;
    expect(names({ rep: 'mine', node })).toEqual([B]);
    // What comes before the branch is known too, but only fills up.
    expect(poolOf([rep], cards, { rep: 'mine', node }).places.filter((p) => !p.early)).toHaveLength(1);
    expect(finishedLines([rep, other], cards)).toHaveLength(5);
    expect(partsOf(rep, cards).map((p) => [p.name, p.lines])).toEqual([['Pirc', 2], ['Indian', 1], ['English', 1]]);
    expect(exists({ mine: rep }, { rep: 'mine', chapter: 'Pirc' })).toBe(true);
    expect(exists({ mine: rep }, { rep: 'mine', chapter: 'gone' })).toBe(false);
    expect(exists({ mine: rep }, { rep: 'gone' })).toBe(false);
  });

  it('names the chapter of a position, and calls the moves before any chapter first moves', () => {
    const groups = Object.fromEntries(poolOf([rep], learn(rep)).places.map((p) => [p.rep.nodes[p.nodeIds[0]!]!.san, p.group.name]));
    expect(groups).toMatchObject({ Bd3: 'Pirc', g3: 'English' });
    // A chapter for the odd replies starts early, and the main replies have chapters further on.
    const odd = ['e4 d6', 'e4 d6 d4 Nf6 Nc3', 'e4 d6 d4 Nf6 Bd3'].reduce((r, moves) => chapter(r, moves, moves), make('odd', 'black', A, B, 'e4 d6 Nc3 e5'));
    const at = (moves: string) => poolOf([odd], learn(odd)).places.find((p) => p.lines[0]!.sans.slice(0, p.lines[0]!.nodeIds.indexOf(p.nodeIds[0]!) + 1).join(' ') === moves)!.group.name;
    expect(at('e4 d6 d4')).toBe('First moves');
    expect(at('e4 d6 Nc3')).toBe('e4 d6');
    expect(at('e4 d6 d4 Nf6 Nc3')).toBe('e4 d6 d4 Nf6 Nc3');
  });
});

describe('picking positions', () => {
  const cards = learn(rep);
  const { places } = poolOf([rep], cards);

  it('never asks the same position twice, and asks the first moves only when there is little else', () => {
    const main = places.filter((p) => !p.early).length;
    for (const seed of seeds) {
      const some = pickPositions(places, cards, main, seeded(seed));
      expect(some).toHaveLength(main);
      expect(new Set(some.map(keyOf)).size).toBe(main);
      expect(some.every((r) => r.to > 2)).toBe(true);
      const all = pickPositions(places, cards, Infinity, seeded(seed));
      expect(new Set(all.map(keyOf)).size).toBe(places.length);
    }
  });

  it('starts one move earlier, so that the opponent plays on the board', () => {
    for (const r of pickPositions(places, cards, Infinity, seeded(3))) {
      expect(r.to - r.from).toBe(2);
      expect(r.line.decisions).toContain(r.line.nodeIds[r.to - 2]);
    }
    const white = make('w', 'white', 'e4 e5 Nf3');
    const first = pickPositions(poolOf([white], learn(white)).places, {}, Infinity, seeded(1)).find((r) => r.to === 1)!;
    expect(first.from).toBe(0);
  });

  it('spreads over the chapters and keeps moves of one line apart', () => {
    for (const seed of seeds) {
      const three = pickPositions(places, cards, 3, seeded(seed));
      expect(new Set(three.map((r) => r.group.id)).size).toBe(3);
      const five = pickPositions(places, cards, 6, seeded(seed));
      five.slice(1).forEach((r, i) => expect(r.line.id).not.toBe(five[i]!.line.id));
    }
  });

  it('is another test each time', () => {
    const orders = new Set(seeds.map((seed) => pickPositions(places, cards, 4, seeded(seed)).map(keyOf).join()));
    expect(orders.size).toBeGreaterThan(10);
  });

  it('leans towards what went wrong or was not asked lately, but only a little', () => {
    const now = 1e12;
    const card = { ...Object.values(cards)[0]!, lastReview: now, right: 1, wrong: 0 };
    expect(weight(card, now)).toBe(1);
    expect(weight({ ...card, right: 0, wrong: 1 }, now)).toBe(2);
    expect(weight({ ...card, lastReview: 0, right: 0, wrong: 1 }, now)).toBe(3);
    const one = make('one', 'black', 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O');
    const pool = poolOf([one], learn(one)).places.filter((p) => !p.early);
    const asked: Cards = Object.fromEntries(pool.map((p, i) => [p.key, { ...card, wrong: i ? 0 : 1, right: i ? 1 : 0 }]));
    const hits = Array.from({ length: 400 }, (_, i) => pickPositions(pool, asked, 1, seeded(i + 1), now)[0]!).filter((r) => keyOf(r) === pool[0]!.key).length;
    // An even draw would give 100 of 400.
    expect(hits).toBeGreaterThan(110);
    expect(hits).toBeLessThan(260);
  });
});

describe('picking lines', () => {
  it('takes whole lines, each once, from different chapters where it can', () => {
    const cards = learn(rep);
    const { lines } = poolOf([rep], cards);
    for (const seed of seeds) {
      const three = pickLines(lines, cards, 3, (r, id) => nodeCardKey(r, r.nodes[id]!), seeded(seed));
      expect(new Set(three.map((r) => r.group.id)).size).toBe(3);
      expect(three.every((r) => r.from === 0 && r.to === r.line.nodeIds.length)).toBe(true);
      const all = pickLines(lines, cards, Infinity, (r, id) => nodeCardKey(r, r.nodes[id]!), seeded(seed));
      expect(new Set(all.map((r) => r.line.id)).size).toBe(4);
      all.slice(1).forEach((r, i) => expect(r.group.id).not.toBe(all[i]!.group.id));
    }
  });

  it('puts neighbours of one kind together only when there is no other way', () => {
    const same = (a: string, b: string) => a[0] === b[0];
    for (const seed of seeds) {
      const out = apart(['a1', 'a2', 'a3', 'b1', 'b2'], same, seeded(seed));
      expect([...out].sort()).toEqual(['a1', 'a2', 'a3', 'b1', 'b2']);
    }
    expect(apart(['a1', 'a2'], same, seeded(1))).toHaveLength(2);
    expect(apart([], same, seeded(1))).toEqual([]);
  });
});

describe('the last choice', () => {
  beforeEach(() => localStorage.clear());
  it('is remembered, and falls back to the default when it can not be read', () => {
    expect(readChoice()).toEqual({ scope: {}, kind: 'positions', count: { positions: 10, lines: 5 } });
    const choice = { scope: { rep: 'mine', chapter: 'Pirc' }, kind: 'lines' as const, count: { positions: 20, lines: 0 } };
    keepChoice(choice);
    expect(readChoice()).toEqual(choice);
    localStorage.setItem('chess-theory:test', '{"count":{"positions":7},"scope":null');
    expect(readChoice().count.positions).toBe(10);
    localStorage.setItem('chess-theory:test', 'null');
    expect(readChoice().kind).toBe('positions');
    const broken = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(() => keepChoice(choice)).not.toThrow();
    broken.mockRestore();
  });
  it('offers only sizes that make a difference', () => {
    expect(sizesFor('positions', 14)).toEqual([10, 0]);
    expect(sizesFor('positions', 10)).toEqual([0]);
    expect(sizeFor('positions', 20, 14)).toBe(0);
    expect(sizeFor('positions', 10, 14)).toBe(10);
  });
});
