import { expect, it, vi } from 'vitest';
import type { Puzzle } from './types';

const puzzle = (id: string): Puzzle => ({ id, fen: '', moves: [], rating: 1200, themes: [], game: '', color: 'white', ours: false });
/** A fresh copy of the store on the same database, as a second tab has. */
async function tab() {
  vi.resetModules();
  const { usePuzzles, PUZZLES_KEY } = await import('./store');
  const { db } = await import('@/store/db');
  await usePuzzles.getState().hydrate();
  return { S: () => usePuzzles.getState(), stored: async () => (await db.kv.get(PUZZLES_KEY))?.value };
}

it('adds up what two open tabs solve instead of keeping only the last one', async () => {
  const [a, b] = [await tab(), await tab()];
  a.S().finish(puzzle('a1'), true);
  a.S().finish(puzzle('a2'), true);
  await vi.waitFor(async () => expect(await a.stored()).toMatchObject({ tries: 2 }));
  b.S().finish(puzzle('b1'), false);
  b.S().finishRush(7, [puzzle('b2')]);
  a.S().finishRush(4, []);
  const done = { a1: 'solved', a2: 'solved', b1: 'failed', b2: 'failed' };
  await vi.waitFor(async () => expect(await a.stored()).toMatchObject({ tries: 3, bestStreak: 2, bestRush: 7, done }));
  await a.S().hydrate();
  expect(a.S().progress).toMatchObject({ tries: 3, bestRush: 7, done });
});
