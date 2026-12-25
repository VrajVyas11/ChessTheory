export type Result = 'win' | 'draw' | 'loss';
/** Short games are judged by Stockfish after move 20. */
export type Length = 'short' | 'full';

export interface RatedGame {
  at: number;
  result: Result;
  length: Length;
  /** About how strong the opponent played. */
  opponent: number;
  before: number;
  after: number;
}

/**
 * The learner's level in one repertoire, or in one opening of it. An estimate on this app's own scale, which leans on the
 * ratings of Lichess: its openings come from players of that rating, but nobody plays against the learner there.
 */
export interface Rating {
  rating: number;
  /** All games ever. The rating moves faster in the first ones. */
  played: number;
  /** The last ones, oldest first. */
  games: RatedGame[];
}
/** By `ratingKey`. */
export type Ratings = Record<string, Rating>;
