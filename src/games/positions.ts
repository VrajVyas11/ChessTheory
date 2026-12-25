import { bookKey, openingKeys } from './replay';
import type { Game } from './types';

/** Later than this the same position hardly ever comes up in two games. */
const PLIES = 40;

const held = new WeakMap<Game, string[]>();
/** The identities of a game's first positions, worked out once. */
export function firstKeys(game: Game): string[] {
  let keys = held.get(game);
  if (!keys) held.set(game, (keys = openingKeys(game.ucis, PLIES)));
  return keys;
}

/** A game that had the position on the board, and the move the user made there. */
export interface Visit { game: Game; ply: number }

/** Every time the user was to move in one of these positions, by position. */
export function visitsOf(games: readonly Game[], positions: ReadonlySet<string>): Map<string, Visit[]> {
  const found = new Map<string, Visit[]>([...positions].map((p) => [p, []]));
  if (!positions.size) return found;
  for (const game of games) {
    firstKeys(game).forEach((key, i) => {
      if (positions.has(key) && i < game.ucis.length && (i % 2 === 0) === (game.color === 'white')) found.get(key)!.push({ game, ply: i + 1 });
    });
  }
  return found;
}

/** In how many games the user played this move in this position. */
export function timesPlayed(games: readonly Game[], fen: string, uci: string): number {
  const key = bookKey(fen);
  return new Set(visitsOf(games, new Set([key])).get(key)!.filter((v) => v.game.ucis[v.ply - 1] === uci).map((v) => v.game.id)).size;
}
