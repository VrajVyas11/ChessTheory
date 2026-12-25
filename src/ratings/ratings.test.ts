import { describe, expect, it, vi } from 'vitest';
import type { DbMove } from '@/analysis';
import { rateGame } from './elo';
import { drawMove, opponentFor } from './opponent';
import { readRatings } from './store';
import type { Rating } from './types';

const game = { at: 1, result: 'win', length: 'short', opponent: 1000 } as const;

describe('rateGame', () => {
  it('starts where the learner chose and moves by the result', () => {
    expect(rateGame(undefined, game)).toMatchObject({ rating: 1060, played: 1, games: [{ before: 1000, after: 1060 }] });
    expect(rateGame(undefined, { ...game, start: 1600, opponent: 1600, result: 'loss' })).toMatchObject({ rating: 1540 });
    expect(rateGame(undefined, { ...game, result: 'draw' }).rating).toBe(1000);
    expect(rateGame(undefined, game).games[0]).not.toHaveProperty('start');
  });
  it('moves less after the first games, and less for the expected result', () => {
    const at = (played: number, opponent: number) => rateGame({ rating: 1000, played, games: [] }, { ...game, opponent }).rating - 1000;
    expect([at(4, 1000), at(5, 1000), at(15, 1000)]).toEqual([60, 30, 15]);
    expect(at(15, 1400)).toBeGreaterThan(at(15, 1000));
    expect(at(15, 600)).toBeLessThan(at(15, 1000));
  });
  it('stays inside its limits and keeps the last fifty games', () => {
    let r: Rating | undefined = { rating: 410, played: 0, games: [] };
    for (let i = 0; i < 60; i++) r = rateGame(r, { ...game, at: i, result: 'loss', opponent: 600 });
    expect(r).toMatchObject({ rating: 400, played: 60 });
    expect(r!.games.map((g) => g.at)).toEqual(Array.from({ length: 50 }, (_, i) => i + 10));
  });
});

describe('opponentFor', () => {
  it('is always close to the rating, and from the right group on Lichess', () => {
    for (let rating = 600; rating <= 2500; rating += 25) {
      const o = opponentFor(rating);
      expect(Math.abs(o.rating - rating), String(rating)).toBeLessThanOrEqual(150);
      expect(o.band, String(rating)).toBeLessThanOrEqual(o.rating);
    }
    expect([opponentFor(400).rating, opponentFor(3000).rating]).toEqual([600, 2500]);
  });
});

describe('drawMove', () => {
  const move = (uci: string, games: number) => ({ uci, san: uci, games }) as DbMove;
  it('follows how often a move is played and leaves out the rare ones', () => {
    const moves = [move('a', 600), move('b', 390), move('c', 10)];
    const drawn = Array.from({ length: 100 }, (_, i) => drawMove(moves, () => i / 100)!.uci);
    expect(drawn.filter((u) => u === 'a').length).toBeGreaterThan(55);
    expect(drawn.filter((u) => u === 'b').length).toBeGreaterThan(35);
    expect(drawn).not.toContain('c');
    expect(drawMove([])).toBeNull();
  });
});

describe('readRatings', () => {
  const held = { 'pirc|': rateGame(undefined, game) };
  it('accepts what was saved and turns down damaged data', () => {
    expect(readRatings(structuredClone(held))).toEqual(held);
    expect(readRatings({})).toEqual({});
    const broken = [null, 'x', [], { a: null }, { a: {} }, { a: { rating: 1, played: 1 } }, { a: { ...held['pirc|'], rating: NaN } }, { a: { ...held['pirc|'], games: [{ at: 1 }] } }];
    for (const value of broken) expect(readRatings(value), JSON.stringify(value)).toBeNull();
  });
});

/** A fresh copy of the store on the same database, as a second tab has. */
async function tab() {
  vi.resetModules();
  const { useRatings, RATINGS_KEY, readRatings: read } = await import('./store');
  const { db } = await import('@/store/db');
  await useRatings.getState().hydrate();
  return { S: () => useRatings.getState(), stored: async () => read((await db.kv.get(RATINGS_KEY))?.value) };
}
it('adds up the games of two open tabs instead of keeping only the last one', async () => {
  const [a, b] = [await tab(), await tab()];
  expect(a.S().finish('pirc|', game)).toMatchObject({ before: 1000, after: 1060 });
  await vi.waitFor(async () => expect((await a.stored())?.['pirc|']).toMatchObject({ played: 1 }));
  b.S().finish('pirc|', { ...game, at: 2 });
  b.S().finish('pirc|kid', { ...game, at: 3, result: 'loss' });
  await vi.waitFor(async () => expect(await a.stored()).toMatchObject({ 'pirc|': { played: 2 }, 'pirc|kid': { played: 1, rating: 940 } }));
});
