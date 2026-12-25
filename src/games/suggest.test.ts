import { describe, expect, it } from 'vitest';
import { CATALOGUE } from '@/content';
import { NEEDED, suggestByAnswers, suggestOpenings } from './suggest';
import { makeGame, times } from './testkit';
import type { Game } from './types';

const none = () => false;
const white = (n: number, moves: string, over: Partial<Game> = {}) => times(n, () => makeGame(moves, over));
const black = (n: number, moves: string, over: Partial<Game> = {}) => white(n, moves, { color: 'black', ...over });
const ids = (list: { opening: { id: string } }[]) => list.map((s) => s.opening.id);
const ITALIAN = 'e4 e5 Nf3 Nc6 Bc4 Be7 d3 d6';
const RARE = 'b3 e5 Bb2 Nc6 e3 d5';

describe('openings from the games', () => {
  it('says nothing about a few games, and does not count other people or the other colour', () => {
    const games = [...white(NEEDED - 1, ITALIAN), ...black(9, 'e4 c6 d4 d5'), ...white(5, ITALIAN, { foreign: true })];
    expect(suggestOpenings(games, 'white', CATALOGUE, none)).toEqual({ games: NEEDED - 1, suggestions: [], known: [] });
  });
  it('starts with what the user plays, with real numbers', () => {
    const games = [...white(5, ITALIAN, { result: 'win' }), ...white(4, ITALIAN), ...white(3, 'd4 d5 Bf4 Nf6'), ...white(28, RARE)];
    const { suggestions } = suggestOpenings(games, 'white', CATALOGUE, none);
    expect(ids(suggestions)).toEqual(['italian']);
    expect(suggestions[0]!.reason).toBe('You reached this in 9 of your 40 games as White and scored 56%. The ratings predict about 50%.');
  });
  it('finds an opening by its position, whatever the order of the moves', () => {
    expect(ids(suggestOpenings(white(8, 'e4 e5 Bc4 Nc6 Nf3 Be7'), 'white', CATALOGUE, none).suggestions)[0]).toBe('italian');
  });
  it('prefers the variation nearly all games go into', () => {
    expect(ids(suggestOpenings(black(8, 'e4 e5 Nf3 Nf6 Nxe5 d6'), 'black', CATALOGUE, none).suggestions)[0]).toBe('petrov');
    const mixed = [...black(4, 'e4 e5 Nf3 Nf6 Nxe5 d6'), ...black(4, 'e4 e5 Nf3 d6 d4 exd4')];
    expect(ids(suggestOpenings(mixed, 'black', CATALOGUE, none).suggestions)[0]).toBe('open-games');
  });
  it('names openings from the library apart and does not suggest their variations', () => {
    const games = [...white(8, 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5'), ...white(4, 'd4 d5 c4 e6 Nc3 Nf6')];
    const { suggestions, known } = suggestOpenings(games, 'white', CATALOGUE, (id) => id === 'italian');
    expect(known.map((o) => o.id)).toEqual(['italian']);
    expect(ids(suggestions)).toEqual(['queens-gambit']);
  });
  it('puts an opening that costs points before one that is played a little more', () => {
    const games = [...white(12, ITALIAN, { result: 'draw' }), ...white(10, 'd4 d5 c4 e6 Nc3 Nf6')];
    const { suggestions } = suggestOpenings(games, 'white', CATALOGUE, none);
    expect(ids(suggestions).slice(0, 2)).toEqual(['queens-gambit', 'italian']);
    expect(suggestions[0]!.reason).toBe('You reached this in 10 of your 22 games as White and scored 0%. The ratings predict about 50%.');
  });
  it('offers an answer to a first move the user faces without an opening of their own', () => {
    const { suggestions } = suggestOpenings([...black(8, 'e4 b6 d4 Bb7'), ...black(2, 'd4 b6 c4 Bb7')], 'black', CATALOGUE, none);
    expect(ids(suggestions)).toEqual(['caro-kann']);
    expect(suggestions[0]!.reason).toBe('You faced 1. e4 in 8 of your 10 games as Black and scored 0%. The ratings predict about 50%. This is one way to meet it.');
  });
  it('follows a style only when the results show one', () => {
    const attacking = black(12, 'd4 Nf6 c4 g6 Nc3 d5', { result: 'win' });
    const solid = black(10, 'd4 d5 c4 c6 Nf3 e6', { result: 'loss' });
    const faced = black(8, 'e4 b6 d4 Bb7');
    const last = (games: Game[]) => suggestOpenings(games, 'black', CATALOGUE, none).suggestions.at(-1)!;
    expect(last([...attacking, ...solid, ...faced])).toMatchObject({ opening: { style: 'Attacking' }, reason: expect.stringContaining('You do well in attacking openings: 100% in 12 games, and 0% in the others.') });
    expect(last([...attacking, ...solid.map((g): Game => ({ ...g, result: 'win' })), ...faced]).opening.id).toBe('caro-kann');
  });
  it('suggests nothing when the games lead to none of the openings', () => {
    expect(suggestOpenings(white(20, RARE), 'white', CATALOGUE, none)).toEqual({ games: 20, suggestions: [], known: [] });
  });
  it('never gives more than three, never one twice, and stays quick with a thousand games', () => {
    const lines = [ITALIAN, 'e4 c5 Nf3 d6', 'e4 e6 d4 d5 e5 c5', 'e4 c6 d4 d5 e5 Bf5', 'd4 d5 c4 e6'];
    const games = lines.flatMap((l) => white(200, l));
    const start = performance.now();
    const { suggestions } = suggestOpenings(games, 'white', CATALOGUE, none);
    expect(performance.now() - start).toBeLessThan(1500);
    expect(new Set(ids(suggestions)).size).toBe(3);
  });
});

describe('openings from the answers', () => {
  const all = (['white', 'black'] as const).flatMap((color) => (['e4', 'd4', 'other'] as const).flatMap((first) => [true, false].map((sharp) => ({ color, first, sharp }))))
    .filter((a) => a.color === 'white' || a.first !== 'other');
  it.each(all)('are always three that fit: %o', (answers) => {
    const list = suggestByAnswers(answers, CATALOGUE, (id) => id === 'black-pirc-kid');
    expect(new Set(ids(list)).size).toBe(3);
    for (const { opening } of list) expect(opening.color).toBe(answers.color);
    if (answers.first !== 'other') expect(list.every((x) => x.opening.moves[0] === answers.first)).toBe(true);
    if (!answers.sharp) expect(list.every((x) => x.opening.style !== 'Attacking')).toBe(true);
  });
  it('meet different replies and say what they are', () => {
    const list = suggestByAnswers({ color: 'white', first: 'e4', sharp: false }, CATALOGUE, none);
    expect(ids(list)).toEqual(['italian', 'alapin', 'french-advance']);
    expect(list[0]!.reason).toBe(`${CATALOGUE.find((o) => o.id === 'italian')!.tagline}. Starts with 1. e4 e5.`);
    // There is no sharp opening here that starts with 1.c4 or 1.Nf3.
    expect(suggestByAnswers({ color: 'white', first: 'other', sharp: true }, CATALOGUE, none)[0]!.reason).toMatch(/ It is calmer than you asked for\.$/);
  });
});
