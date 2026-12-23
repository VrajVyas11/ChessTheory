import type { Color } from '@/domain/types';

export interface Puzzle {
  id: string;
  /** The position before the opponent's move that starts the puzzle. */
  fen: string;
  /** UCI. The first is the opponent's, then the solver and the opponent take turns. */
  moves: string[];
  rating: number;
  themes: string[];
  /** The game it comes from, on Lichess. */
  game: string;
  color: Color;
  /** It arose from an opening of the shipped repertoire. */
  ours: boolean;
}

export type Outcome = 'solved' | 'failed';
export interface PuzzleProgress {
  rating: number;
  /** Rated puzzles tried so far. The rating moves faster at first. */
  tries: number;
  streak: number;
  bestStreak: number;
  /** The last outcome for each puzzle. */
  done: Record<string, Outcome>;
  /** Most puzzles solved in one Rush. */
  bestRush: number;
}
export const NEW_PROGRESS: PuzzleProgress = { rating: 1200, tries: 0, streak: 0, bestStreak: 0, done: {}, bestRush: 0 };

export type Difficulty = 'match' | 'easy' | 'medium' | 'hard';
export interface PuzzleFilter { theme: string; difficulty: Difficulty }
