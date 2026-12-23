import { Chess, validateFen, type Move } from 'chess.js';
import type { Color, Square } from './types';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const isSquare = (s: string): s is Square => /^[a-h][1-8]$/.test(s);
export const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');
export const isValidFen = (fen: string): boolean => validateFen(fen).ok;

/** Endings that can be decided from the current position alone. */
export function positionEnding(fen: string): 'checkmate' | 'stalemate' | 'insufficient material' | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  return chess.isInsufficientMaterial() ? 'insufficient material' : null;
}

/** Position identity without move counters, so transpositions compare equal. */
export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/** How a game is over, given its positions in order. Draws by repetition and the 50-move rule count at once, without a claim. */
export function gameEnding(fens: readonly string[]): ReturnType<typeof positionEnding> | 'repetition' | 'the 50-move rule' {
  const fen = fens[fens.length - 1]!;
  const now = positionEnding(fen);
  if (now) return now;
  const key = positionKey(fen);
  if (fens.filter((f) => positionKey(f) === key).length >= 3) return 'repetition';
  return Number(fen.split(' ')[4]) >= 100 ? 'the 50-move rule' : null;
}

export interface Played { san: string; uci: string; fen: string; move: Move }

/** Plays a SAN or UCI move. Returns null when it is illegal or the FEN is invalid. */
export function play(fen: string, move: string): Played | null {
  try {
    const chess = new Chess(fen);
    const uci = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(move);
    const made = uci
      ? chess.move({ from: uci[1]!, to: uci[2]!, promotion: uci[3] })
      : chess.move(move, { strict: false });
    return { san: made.san, uci: made.from + made.to + (made.promotion ?? ''), fen: chess.fen(), move: made };
  } catch {
    return null;
  }
}

/** Legal destinations by origin square. */
export function destinations(fen: string): Map<Square, Square[]> {
  const out = new Map<Square, Square[]>();
  try {
    for (const m of new Chess(fen).moves({ verbose: true })) {
      const list = out.get(m.from) ?? [];
      if (!list.includes(m.to)) list.push(m.to);
      out.set(m.from, list);
    }
  } catch { /* invalid FEN: nothing is playable */ }
  return out;
}

export function isPromotion(fen: string, from: Square, to: Square): boolean {
  try {
    return new Chess(fen).moves({ square: from as never, verbose: true }).some((m) => m.to === to && !!m.promotion);
  } catch {
    return false;
  }
}

/** Plays SAN/UCI moves in order and stops at the first illegal one. */
export function playLine(fen: string, moves: readonly string[]): Played[] {
  const out: Played[] = [];
  let at = fen;
  for (const m of moves) {
    const p = play(at, m);
    if (!p) break;
    out.push(p);
    at = p.fen;
  }
  return out;
}

/** "3." for White, "3…" for Black, for the move that produced this ply. */
export function moveNumber(ply: number): string {
  return ply % 2 === 1 ? `${(ply + 1) / 2}.` : `${ply / 2}…`;
}

/** "1. e4 d6 2. d4 Nf6". `firstPly` is the ply of the first move. */
export function formatLine(sans: readonly string[], firstPly = 1): string {
  return sans
    .map((san, i) => {
      const ply = firstPly + i;
      if (ply % 2 === 1) return `${(ply + 1) / 2}. ${san}`;
      return i === 0 ? `${ply / 2}… ${san}` : san;
    })
    .join(' ');
}

/** "+0.4", "−1.2", "M3". Centipawns from White's side; ±10000 stands for a forced mate. */
export function formatScore(cp: number): string {
  if (Math.abs(cp) >= 9000) return cp > 0 ? '+M' : '−M';
  const v = Math.abs(cp / 100).toFixed(1);
  return v === '0.0' ? '0.0' : `${cp > 0 ? '+' : '−'}${v}`;
}
