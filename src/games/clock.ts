import type { Game } from './types';

/** Seconds on the user's clock when they started thinking about move `ply`. */
export function secondsLeft(game: Game, ply: number): number | null {
  if (!game.clock) return null;
  return ply > 2 ? game.clocks[ply - 3] ?? null : game.clock.start;
}

export function secondsSpent(game: Game, ply: number): number | null {
  const [left, after] = [secondsLeft(game, ply), game.clocks[ply - 1] ?? null];
  return left === null || after === null || !game.clock ? null : Math.max(0, left + game.clock.increment - after);
}

/** Less than a tenth of the starting time, and never more than two minutes. */
export function shortOfTime(game: Game, ply: number): boolean {
  const left = secondsLeft(game, ply);
  return left !== null && left <= Math.min(120, Math.max(5, game.clock!.start / 10));
}

const HASTY_SECONDS = 2;
/** Moved within two seconds with plenty of time left. In bullet everyone does, so it says nothing there. */
export function tooFast(game: Game, ply: number): boolean {
  if (game.speed === 'bullet' || ply <= 2) return false;
  const [left, spent] = [secondsLeft(game, ply), secondsSpent(game, ply)];
  return left !== null && spent !== null && spent < HASTY_SECONDS && left >= game.clock!.start * 0.3;
}
