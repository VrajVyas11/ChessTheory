import type { Color, Square } from '@/domain/types';
import type { PieceCode } from './pieces';

export type Placement = Map<Square, PieceCode>;

export const FILES = 'abcdefgh';

/** Column and row on screen, 0-7 from the top left. */
export function toXY(square: Square, orientation: Color): { x: number; y: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = square.charCodeAt(1) - 49;
  return orientation === 'white' ? { x: file, y: 7 - rank } : { x: 7 - file, y: rank };
}

/** The square at a screen column and row, or null outside the board. */
export function fromXY(x: number, y: number, orientation: Color): Square | null {
  if (x < 0 || x > 7 || y < 0 || y > 7) return null;
  return orientation === 'white' ? `${FILES[x]}${8 - y}` : `${FILES[7 - x]}${y + 1}`;
}

/** Reads the piece placement of a FEN. Unknown characters are skipped, so a bad FEN gives an odd board, not a crash. */
export function parsePlacement(fen: string): Placement {
  const out: Placement = new Map();
  const rows = (fen.split(' ')[0] ?? '').split('/');
  rows.slice(0, 8).forEach((row, y) => {
    let x = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') { x += Number(ch); continue; }
      if (x < 8 && /[pnbrqk]/i.test(ch)) {
        const upper = ch.toUpperCase();
        out.set(`${FILES[x]}${8 - y}`, `${ch === upper ? 'w' : 'b'}${upper}` as PieceCode);
      }
      x += 1;
    }
  });
  return out;
}

export interface PieceMove { from: Square; to: Square; piece: PieceCode; /** Set when the piece changes kind (promotion, or undoing one). */ was?: PieceCode }
export interface PositionDiff {
  moves: PieceMove[];
  removed: { square: Square; piece: PieceCode }[];
  added: { square: Square; piece: PieceCode }[];
  /** The positions are too far apart to show as moves: `moves` is empty and pieces should fade. */
  jump: boolean;
}

const file = (s: Square) => s.charCodeAt(0);
const rank = (s: Square) => s.charCodeAt(1) - 48;
const distance = (a: Square, b: Square) => Math.hypot(file(a) - file(b), rank(a) - rank(b));

/** Rules out pairings no sequence of a few moves could produce, such as a bishop changing square colour. */
function plausible(piece: PieceCode, from: Square, to: Square): boolean {
  const df = Math.abs(file(from) - file(to));
  const dr = Math.abs(rank(from) - rank(to));
  if (piece[1] === 'P') return dr > 0 && df <= dr;
  if (piece[1] === 'B') return (df + dr) % 2 === 0;
  return true;
}

function isPromotionPair(pawnAt: Square, pawn: PieceCode, pieceAt: Square, piece: PieceCode): boolean {
  const [seventh, eighth] = pawn[0] === 'w' ? [7, 8] : [2, 1];
  return pawn[1] === 'P' && pawn[0] === piece[0] && !'PK'.includes(piece[1]!)
    && rank(pawnAt) === seventh && rank(pieceAt) === eighth && Math.abs(file(pawnAt) - file(pieceAt)) <= 1;
}

/** Two castling moves in a row move four pieces; anything beyond that is a jump. */
const MAX_MOVES = 4;

/** Explains the change from one position to another as piece moves, forwards or backwards. */
export function diffPositions(before: Placement, after: Placement): PositionDiff {
  const gone = [...before].filter(([sq, p]) => after.get(sq) !== p).map(([square, piece]) => ({ square, piece }));
  const came = [...after].filter(([sq, p]) => before.get(sq) !== p).map(([square, piece]) => ({ square, piece }));

  const pairs = came.flatMap((c) => gone
    .filter((g) => g.piece === c.piece && plausible(c.piece, g.square, c.square))
    .map((g) => ({ g, c, d: distance(g.square, c.square) })))
    .sort((a, b) => a.d - b.d);

  const used = new Set<object>();
  const moves: PieceMove[] = [];
  for (const { g, c } of pairs) {
    if (used.has(g) || used.has(c)) continue;
    used.add(g).add(c);
    moves.push({ from: g.square, to: c.square, piece: c.piece });
  }
  for (const c of came) {
    if (used.has(c)) continue;
    const g = gone
      .filter((o) => !used.has(o)
        && (isPromotionPair(o.square, o.piece, c.square, c.piece) || isPromotionPair(c.square, c.piece, o.square, o.piece)))
      .sort((a, b) => distance(a.square, c.square) - distance(b.square, c.square))[0];
    if (!g) continue;
    used.add(g).add(c);
    moves.push({ from: g.square, to: c.square, piece: c.piece, was: g.piece });
  }

  const removed = gone.filter((g) => !used.has(g));
  const added = came.filter((c) => !used.has(c));
  if (moves.length > MAX_MOVES || removed.length + added.length > MAX_MOVES) {
    return { moves: [], removed: gone, added: came, jump: true };
  }
  return { moves, removed, added, jump: false };
}
