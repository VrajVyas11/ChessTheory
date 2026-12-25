import type { Outcome, Puzzle } from './types';

const DAY_MS = 86_400_000;
const dayNumber = (day: string): number => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
const dayName = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** The puzzle of a day (2026-01-31): the same for everybody, and more than a year without a repeat. */
export function dailyPuzzle(puzzles: readonly Puzzle[], day: string): Puzzle {
  const fair = puzzles.filter((p) => p.rating >= 1200 && p.rating <= 1700);
  // The ids are random, so sorting by them mixes themes and ratings, whatever order the file has.
  const pool = (fair.length ? fair : [...puzzles]).sort((a, b) => (a.id < b.id ? -1 : 1));
  return pool[dayNumber(day) % pool.length]!;
}

/** Days in a row solved at the first try. Today counts once it is solved, and doesn't break the run before that. */
export function dailyRun(daily: Readonly<Record<string, Outcome>>, today: string): number {
  let n = dayNumber(today);
  if (!daily[today]) n -= 1;
  let run = 0;
  while (daily[dayName(n - run)] === 'solved') run += 1;
  return run;
}
