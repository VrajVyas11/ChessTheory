import type { Length, Rating, RatedGame, Result } from './types';

export const START_RATING = 1000;
const LOWEST = 400, HIGHEST = 3000;
/** Enough to show how it went. */
const KEPT = 50;
const SCORE: Record<Result, number> = { win: 1, draw: 0.5, loss: 0 };

/** How far one game can move the rating. The first games have to find the level, the later ones only follow it. */
const stepFor = (played: number): number => (played < 5 ? 120 : played < 15 ? 60 : 30);

export interface Finished { at: number; result: Result; length: Length; opponent: number; /** Where the rating begins, for the first game. */ start?: number }

/** Elo: the result against what the difference in rating made likely. */
export function rateGame(held: Rating | undefined, { start = START_RATING, ...game }: Finished): Rating {
  const { rating: before, played, games } = held ?? { rating: start, played: 0, games: [] };
  const expected = 1 / (1 + 10 ** ((game.opponent - before) / 400));
  const after = Math.max(LOWEST, Math.min(HIGHEST, Math.round(before + stepFor(played) * (SCORE[game.result] - expected))));
  const last: RatedGame = { ...game, before, after };
  return { rating: after, played: played + 1, games: [...games, last].slice(-KEPT) };
}
