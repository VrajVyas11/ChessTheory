import type { DbMove, DbSource, RatingBand } from '@/analysis';

export interface Opponent {
  /** About how strong it is. */
  rating: number;
  /** Lichess players of this rating group choose its opening moves. */
  band: RatingBand;
  /** For Stockfish, which takes over when too few games are left. */
  skill: number;
  depth: number;
  /** The share of moves played at random. Stockfish's lowest level alone is still too strong for a beginner. */
  slips: number;
}

/**
 * Estimates, not measured against people. Stockfish's levels 5, 3 and 0, and level 0 with 12, 30 and 50% random moves, played
 * 100 games per step against each other, which gives the distances up to 1800. That level 3 is about 1600 is an assumption,
 * and so is everything above 1800.
 */
const LEVELS: Opponent[] = [
  { rating: 600, band: 0, skill: 0, depth: 2, slips: 0.45 },
  { rating: 800, band: 0, skill: 0, depth: 2, slips: 0.3 },
  { rating: 1000, band: 1000, skill: 0, depth: 2, slips: 0.12 },
  { rating: 1200, band: 1200, skill: 0, depth: 2, slips: 0.05 },
  { rating: 1400, band: 1400, skill: 1, depth: 3, slips: 0 },
  { rating: 1600, band: 1600, skill: 3, depth: 5, slips: 0 },
  { rating: 1800, band: 1800, skill: 5, depth: 6, slips: 0 },
  { rating: 2000, band: 2000, skill: 7, depth: 8, slips: 0 },
  { rating: 2200, band: 2200, skill: 10, depth: 11, slips: 0 },
  { rating: 2500, band: 2500, skill: 14, depth: 15, slips: 0 },
];

/** The opponent closest to a rating. */
export const opponentFor = (rating: number): Opponent =>
  LEVELS.reduce((best, l) => (Math.abs(l.rating - rating) < Math.abs(best.rating - rating) ? l : best));

export const sourceOf = (o: Opponent): DbSource => `r${o.band}`;

/** Fewer games than this in a position say little about what people play there. */
export const ENOUGH_GAMES = 50;
const RARE = 0.02;

/** Draws a move as often as people play it. Moves that hardly anyone plays are left out. */
export function drawMove(moves: readonly DbMove[], random = Math.random): DbMove | null {
  const all = moves.reduce((n, m) => n + m.games, 0);
  const usual = moves.filter((m) => m.games > 0 && m.games >= all * RARE);
  let x = random() * usual.reduce((n, m) => n + m.games, 0);
  for (const m of usual) if ((x -= m.games) <= 0) return m;
  return usual.at(-1) ?? null;
}
