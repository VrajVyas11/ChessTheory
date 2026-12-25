import type { MoveClass } from '@/games';

/** How a coach takes it. Each one has its own picture, see Portrait. */
export const MOODS = ['calm', 'thinking', 'pleased', 'great', 'brilliant', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'finished'] as const;
export type Mood = typeof MOODS[number];

const OF_CLASS: Record<MoveClass, Mood> = {
  brilliant: 'brilliant', great: 'great', best: 'pleased', excellent: 'pleased', good: 'pleased', book: 'book',
  forced: 'calm', inaccuracy: 'inaccuracy', mistake: 'mistake', miss: 'miss', blunder: 'blunder',
};
export const moodFor = (cls: MoveClass | null | undefined): Mood => (cls ? OF_CLASS[cls] : 'calm');

/** For a wrong move that is only known by what it costs, in centipawns. */
export const moodForLoss = (loss: number): Mood => (loss >= 300 ? 'blunder' : loss >= 100 ? 'mistake' : 'inaccuracy');
