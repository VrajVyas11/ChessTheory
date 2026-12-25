import type { Color } from '@/domain/types';
import type { Game, GameReview, Speed } from './types';

/**
 * How strong a player looked in one game. Nobody can read a rating off a single game, so this is a guess made of two things:
 * the rating at which players usually reach this accuracy, and the rating the player came with, which counts for more.
 */

/**
 * Usual accuracy, worked out with `accuracyOf` from 4,900 sides of Lichess games, rated 700 to 2600 (January 2025):
 * accuracy = at 1500 + per hundred points of rating.
 */
const USUAL: Record<'bullet' | 'slower', { at1500: number; per100: number }> = {
  bullet: { at1500: 76.6, per100: 0.74 },
  slower: { at1500: 78.7, per100: 0.9 },
};
const LOWEST = 100, HIGHEST = 3200;
/** Without any rating to start from, a middling one stands in for it, and the moves count for more. */
const MIDDLE = 1500;
/** Fewer moves than this say nothing. */
const ENOUGH = 5;

/** Chess.com gives lower numbers than Lichess to the same players: about 250 fewer at 1600, and nearly the same at the top. */
const onChessCom = (lichess: number): number => 1600 + 1.35 * (lichess - 1850);

/** The rating whose players usually are this accurate. */
function usualFor(accuracy: number, speed: Speed, lichess: boolean): number {
  const { at1500, per100 } = USUAL[speed === 'bullet' ? 'bullet' : 'slower'];
  const rating = 1500 + ((accuracy - at1500) / per100) * 100;
  return Math.max(LOWEST, Math.min(HIGHEST, lichess ? rating : onChessCom(rating)));
}

export function guessRating({ accuracy, moves, rating, speed, lichess }: {
  accuracy: number; /** The player's own moves. */ moves: number; /** Of the player, or else of the opponent. */ rating: number | null; speed: Speed; lichess: boolean;
}): number | null {
  if (moves < ENOUGH) return null;
  const start = rating ?? MIDDLE;
  // The longer the game, the more its accuracy says.
  const weight = (rating === null ? 0.75 : 0.38) * (moves / (moves + 15));
  const guess = start + weight * (usualFor(accuracy, speed, lichess) - start);
  return Math.max(LOWEST, Math.round(guess / 50) * 50);
}

/** The guess for both sides of a reviewed game. */
export function gameRatings(game: Game, review: GameReview): Record<Color, number | null> {
  const side = (color: Color) => {
    const mine = color === game.color;
    const accuracy = mine ? review.accuracy : review.theirAccuracy;
    if (accuracy === undefined) return null;
    const [own, other] = mine ? [game.me, game.opponent] : [game.opponent, game.me];
    return guessRating({
      accuracy, moves: Math.floor((game.ucis.length + (color === 'white' ? 1 : 0)) / 2),
      rating: own.rating ?? other.rating, speed: game.speed, lichess: game.site === 'lichess',
    });
  };
  return { white: side('white'), black: side('black') };
}
