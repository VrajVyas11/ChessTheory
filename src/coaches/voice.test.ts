import { describe, expect, it } from 'vitest';
import type { MoveClass, MoveReview } from '@/games';
import { fensOf } from '@/games/replay';
import { makeGame, makeReview } from '@/games/testkit';
import { LINES, SITUATIONS, type Situation } from './lines';
import { moodFor, moodForLoss } from './moods';
import { COACHES } from './people';
import { anyLine, lineFor, moveMoment, wordsOf } from './voice';

const ids = COACHES.map((c) => c.id);
let key = 0;
const say = (situation: Situation, piece?: 'knight') => lineFor('odin', { situation, key: key++, piece });

describe('the lines', () => {
  it('are there for every coach and situation, more of them where they come often', () => {
    for (const id of ids) for (const situation of SITUATIONS) {
      const often = ['right', 'wrong', 'my-best', 'my-good', 'my-mistake', 'my-blunder', 'my-inaccuracy'].includes(situation);
      expect(LINES[id][situation].length, `${id} ${situation}`).toBeGreaterThanOrEqual(often ? 6 : 3);
    }
  });

  it('are made for the ear and name no move, square or number', () => {
    for (const id of ids) for (const situation of SITUATIONS) for (const line of LINES[id][situation]) {
      const where = `${id} ${situation}: ${line}`;
      expect(line, where).not.toMatch(/[0-9%&/;:()—"]|\b[a-h][1-8]\b/);
      expect(line, where).toMatch(/^[A-Z].*[.!?]$/);
      expect(line.split(' ').length, where).toBeLessThanOrEqual(24);
      expect([...line.matchAll(/\{(\w+)\}/g)].every(([, slot]) => slot === 'piece'), where).toBe(true);
      // While somebody is asked, not even a kind of piece is named.
      if (['ask', 'hint', 'wrong', 'start'].includes(situation)) expect(line, where).not.toMatch(/\b(queen|rook|bishop|knight|pawn)s?\b|\{/i);
      // Only a piece that was really lost has a name.
      if (/^(my|their)-/.test(situation)) expect(line, where).not.toMatch(/\b(queen|rook|bishop|knight|pawn)s?\b/i);
    }
  });

  it('are not shared between two coaches, but for a word or two', () => {
    const all = ids.flatMap((id) => [...new Set(SITUATIONS.flatMap((x) => LINES[id][x]))]).filter((x) => x.split(' ').length > 3);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('choosing a line', () => {
  it('gives the same moment the same line, and never the same twice in a row', () => {
    const moment = { situation: 'my-blunder', key: 'x' } as const;
    expect(lineFor('odin', moment)).toBe(lineFor('odin', moment));
    const said = Array.from({ length: 40 }, () => say('my-mistake')!);
    said.forEach((id, i) => { if (i) expect(id).not.toBe(said[i - 1]); });
    expect(new Set(said).size).toBe(LINES.odin['my-mistake'].length);
  });

  it('has a word for every move, and only lets most questions pass', () => {
    for (const situation of SITUATIONS.filter((x) => x !== 'ask')) for (let i = 0; i < 3; i++) expect(say(situation), situation).not.toBeNull();
    say('right');
    expect(Array.from({ length: 5 }, () => say('ask') !== null)).toEqual([false, false, false, true, false]);
    expect(anyLine('odin', { situation: 'ask', key: 'asked' })).toMatch(/^odin\/ask-\d$/);
  });

  it('goes through all its lines before one comes back', () => {
    const said = Array.from({ length: 21 }, () => say('their-best')!);
    said.forEach((id, i) => expect(said.slice(Math.max(0, i - 6), i), id).not.toContain(id));
  });

  it('names a piece only when it knows one', () => {
    const without = Array.from({ length: 40 }, () => say('my-blunder')!);
    expect(without.some((id) => /[a-z]$/.test(id))).toBe(false);
    const withOne = Array.from({ length: 40 }, () => say('my-blunder', 'knight')!);
    const named = withOne.find((id) => id.endsWith('-knight'))!;
    expect(wordsOf(named)).toBe('A knight, thrown down the well. The well says thank you.');
    for (const id of withOne) expect(wordsOf(id)).not.toMatch(/[{}]|^$/);
  });
});

describe('a move of a game', () => {
  const game = makeGame('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5', { color: 'white' });
  const at = (ply: number, cls: MoveClass, over: Partial<MoveReview> = {}, g = game) => moveMoment({ game: g, m: { ...makeReview(game).moves[0]!, ply, causes: [], reply: null, ...over }, cls, fens: () => fensOf(g) });

  it('tells the user’s moves from the opponent’s', () => {
    expect(at(7, 'mistake')?.situation).toBe('my-mistake');
    expect(at(6, 'miss')?.situation).toBe('their-miss');
    expect(at(6, 'miss', {}, { ...game, foreign: true })).toBeNull();
  });

  it('knows the piece that hangs only if it has no cover', () => {
    const reply = (uci: string) => ({ causes: ['hung-piece' as const], reply: { uci, san: '', line: [] } });
    expect(at(7, 'blunder', reply('d8g5'))?.piece).toBeNull();
    expect(at(6, 'blunder', reply('f3d4'))?.piece).toBeNull();
    expect(at(7, 'blunder', reply('g8f6'))?.piece).toBeNull();
    expect(at(8, 'blunder', reply('d2g5'))?.piece).toBe('queen');
    expect(at(3, 'blunder', reply('d8f3'))?.piece).toBeNull();
  });

  it('speaks of the result when it is mate', () => {
    const mate = makeGame('f3 e5 g4 Qh4#', { color: 'black' });
    expect(at(4, 'best', {}, mate)?.situation).toBe('won');
  });
});

it('has a mood for every move', () => {
  expect((['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder'] as MoveClass[]).map(moodFor))
    .toEqual(['brilliant', 'great', 'pleased', 'pleased', 'pleased', 'book', 'calm', 'inaccuracy', 'mistake', 'miss', 'blunder']);
  expect(moodFor(undefined)).toBe('calm');
  expect([60, 100, 299, 300].map(moodForLoss)).toEqual(['inaccuracy', 'mistake', 'mistake', 'blunder']);
});
