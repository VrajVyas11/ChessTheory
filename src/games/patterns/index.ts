import type { Pattern } from '../types';
import { afterCaptures, hungPieceType, phases, repeatedCauses } from './mistakes';
import { earlyQueen, fianchettoBishop, lateCastling, missingBreak, quickCastling, samePieceTwice } from './plans';
import { departures, knowsTheLines, openingResults } from './repertoire';
import { betterColor, defends, opponents, winningPositions } from './results';
import type { Evidence, Found } from './shared';
import { losesOnTime, rushes, timeTrouble } from './time';

export type { Evidence } from './shared';
export { repeatedMoves } from './repeats';

const DETECTORS: ((e: Evidence) => Found[])[] = [
  departures, openingResults, knowsTheLines,
  missingBreak, lateCastling, samePieceTwice, earlyQueen, fianchettoBishop, quickCastling,
  phases, repeatedCauses, hungPieceType, afterCaptures,
  losesOnTime, timeTrouble, rushes,
  winningPositions, defends, opponents, betterColor,
];
/** More than this and nobody knows where to begin. */
const MOST = { weakness: 10, strength: 3 };

/** What keeps happening in these games. The costliest first, weaknesses before strengths. */
export function findPatterns(evidence: Evidence): Pattern[] {
  const found = DETECTORS.flatMap((detect) => detect(evidence)).sort((a, b) => b.cost - a.cost);
  return (['weakness', 'strength'] as const).flatMap((kind) => found.filter((p) => p.kind === kind).slice(0, MOST[kind]).map(({ cost: _cost, ...p }) => p));
}
