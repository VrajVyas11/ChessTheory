import type { Color, Repertoire } from '@/domain/types';
import { checkBook } from './book';
import { isMistake } from './judge';
import { stepsOf, type Step } from './replay';
import type { BookCheck, Game, GameReview, MoveReview, Tally } from './types';

/** Everything the report knows about one game, worked out once. */
export interface Facts {
  game: Game;
  review: GameReview | null;
  book: BookCheck | null;
  steps: Step[];
  /** The user's mistakes and blunders. */
  mistakes: MoveReview[];
}

const checks = new WeakMap<Repertoire, WeakMap<Game, BookCheck | null>>();
/** Checks are kept per repertoire, so a report after each reviewed game costs almost nothing. */
function bookFor(game: Game, repertoires: Repertoire[]): BookCheck | null {
  let best: BookCheck | null = null;
  for (const rep of repertoires) {
    if (rep.color !== game.color) continue;
    let known = checks.get(rep);
    if (!known) checks.set(rep, (known = new WeakMap()));
    let check = known.get(game);
    if (check === undefined) known.set(game, (check = checkBook(game, [rep])));
    if (check && (!best || check.plies > best.plies)) best = check;
  }
  return best;
}

export const factsOf = (game: Game, review: GameReview | undefined, repertoires: Repertoire[]): Facts => ({
  game, review: review ?? null, book: bookFor(game, repertoires), steps: stepsOf(game),
  mistakes: review?.moves.filter((m) => isMistake(m.judgement)) ?? [],
});

export function tally(list: readonly Facts[]): Tally {
  const count = (r: Game['result']) => list.filter((f) => f.game.result === r).length;
  const accuracies = list.flatMap((f) => f.review?.accuracy ?? []);
  return {
    games: list.length, wins: count('win'), draws: count('draw'), losses: count('loss'),
    accuracy: accuracies.length ? Math.round(mean(accuracies) * 10) / 10 : null,
  };
}

export const mean = (list: readonly number[]): number => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
export const pointsOf = (game: Game): number => (game.result === 'win' ? 1 : game.result === 'draw' ? 0.5 : 0);
/** Points scored in percent, a draw counting half. */
export const scoreOf = (list: readonly Pick<Facts, 'game'>[]): number => 100 * mean(list.map((f) => pointsOf(f.game)));
export const mine = (f: Facts): Step[] => f.steps.filter((s) => s.color === f.game.color);
export const enemyOf = (color: Color): Color => (color === 'white' ? 'black' : 'white');
