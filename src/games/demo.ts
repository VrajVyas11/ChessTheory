import data from './fixtures/demo.json';
import type { Game, GameReview } from './types';

/** Nine real games of a well-known player with their reviews, for tests only. In some the user is put on the other side, to show more mistakes. */
export const DEMO = data as unknown as { games: Game[]; reviews: Record<string, GameReview> };
