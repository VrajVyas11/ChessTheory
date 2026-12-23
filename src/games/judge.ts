import type { Color } from '@/domain/types';
import type { Judgement, Phase } from './types';

export const MATE = 10000;

/** Chance to win in percent for the side whose score this is. The formula Lichess uses. */
export const winChance = (cp: number): number => 100 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp))));

/** The same, seen by one player, from a score given from White's side. */
export const chanceFor = (color: Color, cp: number): number => winChance(color === 'white' ? cp : -cp);

export const isMistake = (j: Judgement): boolean => j === 'mistake' || j === 'blunder';

export const moveAccuracy = (loss: number): number => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669 + 1));

/**
 * Accuracy of one player over a game, 0 to 100, as Lichess computes it: the average of a mean weighted by
 * how sharp the game was at that point and the harmonic mean, which makes single big errors count.
 */
export function accuracyOf(evals: readonly number[], color: Color): number {
  const chances = evals.map(winChance);
  const moves = evals.length - 1;
  if (moves < 1) return 100;
  const size = Math.max(2, Math.min(8, Math.floor(moves / 10)));
  let weighted = 0;
  let weights = 0;
  let inverse = 0;
  let count = 0;
  for (let i = color === 'white' ? 0 : 1; i < moves; i += 2) {
    const drop = color === 'white' ? chances[i]! - chances[i + 1]! : chances[i + 1]! - chances[i]!;
    const accuracy = moveAccuracy(Math.max(0, drop));
    const from = Math.max(0, Math.min(i + 1 - size + 1, chances.length - size));
    const weight = Math.max(0.5, Math.min(12, deviation(chances.slice(from, from + size))));
    weighted += accuracy * weight;
    weights += weight;
    inverse += 1 / Math.max(1, accuracy);
    count++;
  }
  return count ? (weighted / weights + count / inverse) / 2 : 100;
}

function deviation(list: number[]): number {
  const mean = list.reduce((a, b) => a + b, 0) / list.length;
  return Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0) / list.length);
}

/** Counted from the pieces left, not from the move number alone: early queen trades reach the endgame sooner. */
export function phaseOf(fen: string, ply: number): Phase {
  const pieces = fen.split(' ', 1)[0]!.replace(/[^nbrq]/gi, '').length;
  if (pieces <= 6) return 'endgame';
  return ply <= 20 && pieces >= 11 ? 'opening' : 'middlegame';
}
