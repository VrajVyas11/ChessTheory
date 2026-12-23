import { formatScore, moveNumber } from '@/domain/chess';
import type { Color } from '@/domain/types';
import { classOf, LIMITS } from './classes';
import { chanceFor, moveAccuracy } from './judge';
import { CLASSES } from './names';
import { swapped } from './causes';
import { fensOf } from './replay';
import { REVIEW_VERSION, type Game, type GameReview, type MoveClass, type MoveReview, type Phase } from './types';

export type Side = Color;
const enemy = (c: Color): Color => (c === 'white' ? 'black' : 'white');
export const needsNewReview = (r: GameReview): boolean => (r.version ?? 1) < REVIEW_VERSION;

/** Every reviewed move, in the order of the game. Old reviews only know the user's own. */
export const movesOf = (r: GameReview): MoveReview[] => [...r.moves, ...(r.theirs ?? [])].sort((a, b) => a.ply - b.ply);

export function classesOf(r: GameReview): Map<number, MoveClass> {
  return new Map(movesOf(r).map((m) => [m.ply, classOf(m)]));
}

export function countClasses(r: GameReview, plies: number): Record<Color, Record<MoveClass, number>> {
  const empty = () => Object.fromEntries(CLASSES.map((c) => [c, 0])) as Record<MoveClass, number>;
  const counts = { white: empty(), black: empty() };
  for (const [ply, cls] of classesOf(r)) if (ply <= plies) counts[ply % 2 ? 'white' : 'black'][cls]++;
  return counts;
}

/** Moves worth stopping at. */
export const isKey = (cls: MoveClass | undefined): boolean => !!cls && ['brilliant', 'great', 'miss', 'mistake', 'blunder'].includes(cls);

export interface PhaseGrade { phase: Phase; accuracy: Record<Color, number | null>; cls: Record<Color, MoveClass | null> }
/** Average accuracy of the moves in each phase, and the class such a move would have. */
export function phaseGrades(r: GameReview): PhaseGrade[] {
  const all = movesOf(r);
  return (['opening', 'middlegame', 'endgame'] as const).flatMap((phase): PhaseGrade[] => {
    const of = (color: Color): number | null => {
      const moves = all.filter((m) => m.phase === phase && (m.ply % 2 === 1) === (color === 'white'));
      return moves.length ? moves.reduce((sum, m) => sum + moveAccuracy(m.loss), 0) / moves.length : null;
    };
    const accuracy = { white: of('white'), black: of('black') };
    if (accuracy.white === null && accuracy.black === null) return [];
    return [{ phase, accuracy, cls: { white: phaseClass(accuracy.white), black: phaseClass(accuracy.black) } }];
  });
}
function phaseClass(accuracy: number | null): MoveClass | null {
  if (accuracy === null) return null;
  return accuracy >= 96 ? 'best' : accuracy >= 91 ? 'excellent' : accuracy >= 84 ? 'good' : accuracy >= 74 ? 'inaccuracy' : accuracy >= 60 ? 'mistake' : 'blunder';
}

const SIDE: Record<Color, string> = { white: 'White', black: 'Black' };
const CLEAR = 70;
const scoreText = (cp: number): string => (Math.abs(cp) >= 9000 ? `a forced mate for ${cp > 0 ? 'White' : 'Black'}` : formatScore(cp));

/** One or two sentences on what decided the game, and the move to look at. */
export function decidedBy(game: Game, r: GameReview): { text: string; ply: number | null } {
  const last = r.evals.length - 1;
  const winner = game.result === 'draw' ? null : game.result === 'win' ? game.color : enemy(game.color);
  const turning = (color: Color): number | null => {
    if (chanceFor(color, r.evals[last]!) < CLEAR) return null;
    let ply = last;
    while (ply > 0 && chanceFor(color, r.evals[ply - 1]!) >= CLEAR) ply--;
    return ply || null;
  };
  const played = (ply: number) => moveNumber(ply) + game.sans[ply - 1]!;
  if (!winner) {
    const swings = movesOf(r).filter((m) => m.loss > 20).sort((a, b) => b.loss - a.loss)[0];
    if (swings) return { ply: swings.ply, text: `The biggest chance came with ${played(swings.ply)}, which took the score from ${scoreText(swings.before)} to ${scoreText(swings.after)}. ${game.ending === 'unfinished' ? 'The game has no result.' : 'It still ended in a draw.'}` };
    const peak = r.evals.reduce((top, cp, i) => (Math.abs(cp) > Math.abs(r.evals[top]!) ? i : top), 0);
    const ahead: Color = r.evals[peak]! > 0 ? 'white' : 'black';
    if (peak && chanceFor(ahead, r.evals[peak]!) >= CLEAR) {
      return { ply: peak, text: `${SIDE[ahead]} was winning after ${played(peak)}, with a score of ${scoreText(r.evals[peak]!)}. ${game.ending === 'unfinished' ? 'The game has no result.' : 'It still ended in a draw.'}` };
    }
    return { ply: null, text: game.ending === 'unfinished' ? 'No single move decided this game, and it has no result.' : 'Neither side was ever clearly winning, and a draw was the fair result.' };
  }
  const loser = enemy(winner);
  const ply = turning(winner);
  if (!ply) {
    const how = game.ending === 'time' ? `${SIDE[loser]} lost on time` : game.ending === 'resignation' ? `${SIDE[loser]} resigned` : `${SIDE[winner]} won`;
    const cp = r.evals[last]!;
    const state = chanceFor(loser, cp) >= CLEAR ? `${SIDE[loser]} was winning on the board` : 'the position was still open';
    return { ply: null, text: `${how} although ${state}. The last score was ${scoreText(cp)}.` };
  }
  const move = movesOf(r).find((m) => m.ply === ply);
  const mover: Color = ply % 2 ? 'white' : 'black';
  if (mover === winner || !move) {
    return { ply, text: `${SIDE[winner]} took control for good with ${played(ply)} and the score was ${scoreText(r.evals[ply]!)} from there. ${biggest(r, game, loser, ply)}`.trim() };
  }
  const turned = move.loss > LIMITS.inaccuracy ? `${played(ply)} decided the game` : `The game slipped away with ${played(ply)}`;
  return { ply, text: `${turned}. The score went from ${scoreText(move.before)} to ${scoreText(move.after)}, and ${SIDE[loser]} never got back.${costOf(game, move)}` };
}

function biggest(r: GameReview, game: Game, side: Color, except: number): string {
  const m = movesOf(r).filter((x) => x.ply !== except && (x.ply % 2 === 1) === (side === 'white') && x.loss > 10).sort((a, b) => b.loss - a.loss)[0];
  return m ? `The costliest move by ${SIDE[side]} was ${moveNumber(m.ply)}${game.sans[m.ply - 1]}.` : '';
}
/** Material that left the board for good within the next few moves of the game itself. */
function costOf(game: Game, m: MoveReview): string {
  const fens = fensOf(game);
  const end = Math.min(fens.length - 1, m.ply + 5);
  const gone = swapped(fens[m.ply - 1]!, fens[end]!, m.ply % 2 ? 'w' : 'b');
  return gone && !/pawn/.test(gone) && !gone.includes(' for ') ? ` It cost ${gone}.` : '';
}

