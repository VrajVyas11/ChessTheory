import { expect, it } from 'vitest';
import { guessRating } from './rating';

const game = { accuracy: 83.4, moves: 32, rating: 1140, speed: 'rapid' as const, lichess: false };

it('puts an accurate game well above the rating, and an ordinary one near it', () => {
  const ordinary = guessRating(game)!;
  const strong = guessRating({ ...game, accuracy: 93.9, rating: 1083 })!;
  expect(ordinary).toBeGreaterThanOrEqual(1150);
  expect(ordinary).toBeLessThanOrEqual(1350);
  expect(strong).toBeGreaterThanOrEqual(1500);
  expect(strong).toBeLessThanOrEqual(1750);
  expect(guessRating({ ...game, accuracy: 60 })!).toBeLessThan(1000);
});

it('never goes down when the accuracy goes up, and stays within what ratings there are', () => {
  for (const rating of [null, 300, 1500, 2850]) {
    let last = 0;
    for (let accuracy = 0; accuracy <= 100; accuracy += 2.5) {
      const guess = guessRating({ ...game, accuracy, rating })!;
      expect(guess % 50).toBe(0);
      expect(guess).toBeGreaterThanOrEqual(Math.max(100, last));
      last = guess;
    }
    expect(last).toBeLessThanOrEqual(3200);
  }
});

it('trusts a long game more than a short one, and says nothing after a few moves', () => {
  const accurate = { ...game, accuracy: 95 };
  expect(guessRating({ ...accurate, moves: 60 })!).toBeGreaterThan(guessRating({ ...accurate, moves: 10 })!);
  expect(guessRating({ ...accurate, moves: 4 })).toBeNull();
});
