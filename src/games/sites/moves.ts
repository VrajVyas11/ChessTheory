import { Chess } from 'chess.js';

/** Shortest game worth looking at: two moves by each side. */
export const MIN_PLIES = 4;

/** Reads the moves of a game from the normal starting position. Null when one of them is illegal. */
export function readMoves(list: readonly string[]): { ucis: string[]; sans: string[] } | null {
  const chess = new Chess();
  const ucis: string[] = [];
  const sans: string[] = [];
  try {
    for (const san of list) {
      const m = chess.move(san, { strict: false });
      ucis.push(m.from + m.to + (m.promotion ?? ''));
      sans.push(m.san);
    }
  } catch {
    return null;
  }
  return { ucis, sans };
}
