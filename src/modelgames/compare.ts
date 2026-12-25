import type { EngineLine } from '@/analysis';
import { playLine, turnOf } from '@/domain/chess';
import { chanceFor } from '@/games';

/** What the engine makes of a move that wasn't played in the game. */
export interface Verdict {
  kind: 'good' | 'weaker' | 'bad';
  why?: 'material' | 'mate';
  /** Winning chances lost against the move of the game, in percent. */
  loss: number;
  /** The same in pawns, where that says anything. */
  pawns: number | null;
}

const AS_GOOD = 3, WEAKER = 10;
const WORTH: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** Pieces on the board, White's minus Black's. */
export function material(fen: string): number {
  let sum = 0;
  for (const c of fen.split(' ', 1)[0]!) {
    const worth = WORTH[c.toLowerCase()];
    if (worth) sum += c === c.toLowerCase() ? -worth : worth;
  }
  return sum;
}

/** The material once the first exchanges of a line are over. */
function settled(fen: string, line: EngineLine): number {
  const moves = playLine(fen, line.uci.slice(0, 8));
  let at = 0;
  moves.forEach((m, i) => { if (m.san.includes('x') || m.san.includes('=')) at = i + 1; });
  return material(at ? moves[at - 1]!.fen : fen);
}

/**
 * Compares a move with the one of the game, from the best line after each.
 * `before` is the last quiet position, before the opponent's move: a piece that hung there was not lost by this guess.
 */
export function compareMoves(before: string, tried: { fen: string; line: EngineLine }, real: { fen: string; line: EngineLine }): Verdict {
  // After our move the opponent is to move.
  const color = turnOf(real.fen) === 'white' ? 'black' : 'white';
  const ours = (n: number) => (color === 'white' ? n : -n);
  const loss = chanceFor(color, real.line.cp) - chanceFor(color, tried.line.cp);
  const known = Math.abs(real.line.cp) < 1000 && Math.abs(tried.line.cp) < 1000;
  const pawns = known ? Math.max(0, ours(real.line.cp - tried.line.cp)) / 100 : null;
  if (loss <= WEAKER) return { kind: loss <= AS_GOOD ? 'good' : 'weaker', loss, pawns };
  if (ours(tried.line.cp) <= -9000) return { kind: 'bad', why: 'mate', loss, pawns };
  const end = ours(settled(tried.fen, tried.line));
  const lost = end < ours(material(before)) && end < ours(settled(real.fen, real.line));
  return { kind: 'bad', why: lost ? 'material' : undefined, loss, pawns };
}
