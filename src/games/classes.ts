import { Chess } from 'chess.js';
import { play } from '@/domain/chess';
import type { Evaluation } from './evaluator';
import { chanceFor } from './judge';
import { PIECE_NAME } from './names';
import { bestCapture, gainOf, material, quietLine, sideToMove, VALUE } from './tactics';
import type { Judgement, MoveClass, MoveReview } from './types';

/**
 * The class of a move, from the winning chances it costs. All chances are the mover's, 0 to 100.
 * The two praising classes are only given on facts: a real sacrifice, or a second choice that is clearly worse.
 */

/** Most winning chances a move may cost and still be called this. More than the last is a blunder. */
export const LIMITS = { excellent: 2, good: 5, inaccuracy: 10, mistake: 20 } as const;
/** Below the first the game is lost anyway; above the second it is still easily won. */
const LOST = 8;
const WON = 90;
/** From here on the game is winning, about three pawns up. */
const WINNING = 75;
/** Not worse than this counts as holding the game. */
const HOLDS = 45;
/** A side with more than the first is winning, with less than the second losing. In between the game is open. */
const RESULT = { won: 70, open: 40 } as const;
const resultOf = (chance: number): number => (chance >= RESULT.won ? 2 : chance >= RESULT.open ? 1 : 0);
/** A great move is this much better than the second choice. */
const ONLY_MOVE = 10;
/** An error by the opponent that is worth punishing. */
const CHANCE = 10;
const NEAR_MATE = 3;
const FAR_MATE = 5;
/** Smallest sacrifice that counts, in pawns: a rook for a knight, or a piece for a pawn. */
const SACRIFICE = 2;

export interface Ply {
  fen: string;
  fenAfter: string;
  uci: string;
  /** The engine's best lines before the move, best first, and its best line after it. */
  before: Evaluation[];
  after: Evaluation;
  /** The opponent's move just before, and what it cost them. */
  previous: { uci: string; captured: boolean; loss: number } | null;
  /** Pawns the mover came out ahead by over the last two half moves. Handing that back is no sacrifice. */
  banked?: number;
  book: boolean;
  /** True when both positions got the long look. Nothing is praised without it. */
  checked: boolean;
}
export interface Verdict { cls: MoveClass; loss: number; second?: Evaluation; gave?: string }

const colorOf = (fen: string) => (sideToMove(fen) === 'w' ? 'white' as const : 'black' as const);
const matesFor = (e: Evaluation, white: boolean): number | null => (e.mate && e.mate > 0 === white ? Math.abs(e.mate) : null);

/** Winning chances lost. The engine's own choice never costs anything, whatever the search wobble. */
export function lossOf({ fen, uci, before, after }: Pick<Ply, 'fen' | 'uci' | 'before' | 'after'>): number {
  const color = colorOf(fen);
  const best = before[0]!;
  if (best.line[0] === uci) return 0;
  return Math.max(0, chanceFor(color, best.cp) - chanceFor(color, after.cp));
}

/** The class by cost alone. Enough for the first, provisional pass. */
export function plainClass(p: Pick<Ply, 'fen' | 'uci' | 'before' | 'after' | 'book'>): Verdict {
  const loss = lossOf(p);
  const color = colorOf(p.fen);
  if (p.before.length === 1 && new Chess(p.fen).moves().length === 1) return { cls: 'forced', loss: 0 };
  if (p.book && loss <= LIMITS.inaccuracy) return { cls: 'book', loss };
  if (p.before[0]!.line[0] === p.uci) return { cls: 'best', loss: 0 };
  if (loss <= LIMITS.excellent) return { cls: 'excellent', loss };
  const decided = chanceFor(color, p.before[0]!.cp) < LOST || chanceFor(color, p.after.cp) > WON;
  if (decided || loss <= LIMITS.good) return { cls: 'good', loss };
  return { cls: loss <= LIMITS.inaccuracy ? 'inaccuracy' : loss <= LIMITS.mistake ? 'mistake' : 'blunder', loss };
}

export function classify(p: Ply): Verdict {
  const plain = plainClass(p);
  if (plain.cls === 'forced' || plain.cls === 'book') return plain;
  if (missed(p, plain.loss)) return { ...plain, cls: 'miss' };
  if (!p.checked || plain.loss > LIMITS.excellent) return plain;
  const gave = brilliant(p);
  if (gave) return { ...plain, cls: 'brilliant', gave };
  if (great(p)) return { ...plain, cls: 'great', second: p.before[1]! };
  return plain;
}

/** A chance that was there and is gone: after an error by the opponent, a near mate, or a piece to win. */
function missed(p: Ply, loss: number): boolean {
  if (p.before[0]!.line[0] === p.uci) return false;
  const color = colorOf(p.fen);
  const white = color === 'white';
  const [was, now] = [chanceFor(color, p.before[0]!.cp), chanceFor(color, p.after.cp)];
  const mate = matesFor(p.before[0]!, white);
  const mated = p.after.mate === 0 && p.after.cp > 0 === white;
  if (mate && !mated && !matesFor(p.after, white) && now >= HOLDS && (mate <= NEAR_MATE || (mate <= FAR_MATE && now <= WON))) return true;
  if (loss <= LIMITS.inaccuracy || now > WON) return false;
  // Back to where it was before the opponent went wrong. Anything worse is an error of its own.
  if (p.previous && p.previous.loss > CHANCE && was >= 50 && now >= was - p.previous.loss - LIMITS.good) return true;
  if (now < HOLDS) return false;
  const me = sideToMove(p.fen);
  const start = material(p.fen, me);
  const swing = (fen: string, line: string[]) => { const end = quietLine(fen, line).at(-1); return end ? material(end.fen, me) - start : 0; };
  return swing(p.fen, p.before[0]!.line) >= 3 && swing(p.fenAfter, p.after.line) >= -1;
}

const isRecapture = (p: Pick<Ply, 'uci' | 'previous'>): boolean => !!p.previous?.captured && p.previous.uci.slice(2, 4) === p.uci.slice(2, 4);

/** The second choice loses at least ten points and with them the win or the balance. Obvious moves don't count. */
function great(p: Ply): boolean {
  const [best, second] = p.before;
  if (!best || !second || best.line[0] !== p.uci || isRecapture(p)) return false;
  const color = colorOf(p.fen);
  const [first, next, now] = [best.cp, second.cp, p.after.cp].map((cp) => chanceFor(color, cp)) as [number, number, number];
  if (first - next < ONLY_MOVE || now - next < ONLY_MOVE || now < HOLDS || resultOf(now) <= resultOf(next)) return false;
  return !obvious(p);
}

/** Mate itself, simply taking a pawn or a piece for free, or stepping out of check when there is hardly a choice. */
function obvious(p: Pick<Ply, 'fen' | 'uci'>): boolean {
  const made = play(p.fen, p.uci)!;
  if (made.san.endsWith('#')) return true;
  if (made.move.captured && gainOf(made) >= 1) return true;
  const chess = new Chess(p.fen);
  return chess.isCheck() && chess.moves().length <= 3;
}

/** Quick test on the engine's numbers, so that only real candidates get the long look. */
export function mayBeGreat(p: Omit<Ply, 'checked' | 'book'>): boolean {
  const [best, second] = p.before;
  if (!best || !second || best.line[0] !== p.uci || isRecapture(p)) return false;
  const color = colorOf(p.fen);
  const [first, next] = [chanceFor(color, best.cp), chanceFor(color, second.cp)];
  // A little wider than the rule itself, because the long look may still shift the numbers.
  return first - next >= ONLY_MOVE - 2 && resultOf(first + 3) > resultOf(next - 3) && first >= HOLDS && !obvious(p);
}

export function mayBeBrilliant(p: Omit<Ply, 'checked' | 'book'>): boolean {
  return lossOf(p) <= LIMITS.good && soundAndNeeded(p) && !!sacrificeOf(p.fen, p.uci, p.banked);
}

function soundAndNeeded({ fen, uci, before, after }: Pick<Ply, 'fen' | 'uci' | 'before' | 'after'>): boolean {
  const color = colorOf(fen);
  const other = before.find((e) => e.line[0] !== uci);
  return !!other && chanceFor(color, other.cp) < WINNING && chanceFor(color, after.cp) >= HOLDS;
}

/** What the move gives up, when it is a sound sacrifice that was not needed only for show. Null otherwise. */
function brilliant(p: Ply): string | null {
  if (!soundAndNeeded(p)) return null;
  const sacrifice = sacrificeOf(p.fen, p.uci, p.banked);
  if (!sacrifice) return null;
  // The engine's own play must not simply win the material back at once: that would be a trade.
  const me = sideToMove(p.fen);
  const line = quietLine(p.fenAfter, p.after.line.slice(0, 4));
  const accepted = line[0]?.move.to === sacrifice.square && line[0].move.captured;
  if (accepted && line.length > 1 && material(line.at(-1)!.fen, me) >= material(p.fen, me) && !p.after.mate) return null;
  return sacrifice.piece;
}

/**
 * The piece the opponent may take after this move at a real profit, counting what the move itself took and
 * the move before had won, and what can be taken back right after. Null when nothing is given up, or when every move would lose as much.
 */
export function sacrificeOf(fen: string, uci: string, banked = 0): { piece: string; square: string } | null {
  const made = play(fen, uci);
  if (!made || made.san.endsWith('#')) return null;
  const won = banked + (made.move.captured ? VALUE[made.move.captured] : 0);
  let most = 0;
  let given: { piece: string; square: string } | null = null;
  for (const m of new Chess(made.fen).moves({ verbose: true })) {
    if (!m.captured || m.captured === 'p' || VALUE[m.captured] - won < SACRIFICE) continue;
    const net = VALUE[m.captured] - won - bestCapture(m.after);
    if (net >= SACRIFICE && net > most) {
      most = net;
      given = { piece: `a ${PIECE_NAME[m.captured]}`, square: m.to };
    }
  }
  if (!given) return null;
  return hadChoice(fen, uci, most) ? given : null;
}

/** Some other move would have kept the material, so giving it up was a decision. */
function hadChoice(fen: string, uci: string, cost: number): boolean {
  for (const m of new Chess(fen).moves({ verbose: true })) {
    if (m.lan === uci) continue;
    const back = m.captured ? VALUE[m.captured] : 0;
    if (bestCapture(m.after) - back < Math.min(SACRIFICE, cost)) return true;
  }
  return false;
}

/** The coarser grade behind a class. A miss counts as something to practise. */
export function gradeOf(cls: MoveClass, loss: number): Judgement {
  if (cls === 'brilliant' || cls === 'great' || cls === 'best' || cls === 'forced') return 'best';
  if (cls === 'excellent' || cls === 'good' || cls === 'book') return 'good';
  if (cls === 'miss') return loss > LIMITS.mistake ? 'blunder' : 'mistake';
  return cls;
}

/** Reviews from the first version only have the grade. */
export const classOf = (m: Pick<MoveReview, 'cls' | 'judgement'>): MoveClass => m.cls ?? m.judgement;

