import type { Color, Square } from '@/domain/types';
import type { Game, GameReview } from './types';

/**
 * Replays moves that are already known to be legal. The rules engine is about fifty times slower,
 * which matters when a report reads a thousand games. Plies count from 1: move `ply` is `ucis[ply - 1]`.
 */
export interface Step {
  ply: number;
  color: Color;
  from: Square;
  to: Square;
  /** Lower case letters: p n b r q k. */
  piece: string;
  captured: string | null;
  castles: boolean;
}

interface Position { squares: string[]; white: boolean; castling: string; ep: string; half: number; full: number }

const FILES = 'abcdefgh';
const at = (square: string): number => (8 - Number(square[1])) * 8 + square.charCodeAt(0) - 97;
const LOST_RIGHTS: Record<string, RegExp> = { e1: /[KQ]/g, a1: /Q/g, h1: /K/g, e8: /[kq]/g, a8: /q/g, h8: /k/g };

function start(): Position {
  const squares = [...'rnbqkbnrpppppppp', ...Array<string>(32).fill(''), ...'PPPPPPPPRNBQKBNR'];
  return { squares, white: true, castling: 'KQkq', ep: '-', half: 0, full: 1 };
}

function advance(p: Position, uci: string): { piece: string; captured: string | null; castles: boolean } {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const [a, b] = [at(from), at(to)];
  const mover = p.squares[a]!;
  const piece = mover.toLowerCase();
  let captured = p.squares[b]!.toLowerCase() || null;
  if (piece === 'p' && from[0] !== to[0] && !captured) {
    captured = 'p';
    p.squares[at(to[0]! + from[1]!)] = '';
  }
  p.squares[a] = '';
  p.squares[b] = uci[4] ? (p.white ? uci[4].toUpperCase() : uci[4]) : mover;
  const castles = piece === 'k' && Math.abs(a - b) === 2;
  if (castles) {
    const short = b > a;
    p.squares[short ? b + 1 : b - 2] = '';
    p.squares[short ? b - 1 : b + 1] = p.white ? 'R' : 'r';
  }
  for (const s of [from, to]) if (LOST_RIGHTS[s]) p.castling = p.castling.replace(LOST_RIGHTS[s], '');
  // Like the rules engine, name the en passant square only when a pawn stands ready to take there.
  p.ep = '-';
  if (piece === 'p' && Math.abs(a - b) === 16) {
    const enemy = p.white ? 'p' : 'P';
    const file = b % 8;
    if ((file > 0 && p.squares[b - 1] === enemy) || (file < 7 && p.squares[b + 1] === enemy)) p.ep = FILES[file]! + (p.white ? '3' : '6');
  }
  p.half = piece === 'p' || captured ? 0 : p.half + 1;
  if (!p.white) p.full++;
  p.white = !p.white;
  return { piece, captured, castles };
}

function placement(squares: string[]): string {
  let out = '';
  for (let r = 0; r < 8; r++) {
    let gap = 0;
    for (let f = 0; f < 8; f++) {
      const x = squares[r * 8 + f];
      if (!x) { gap++; continue; }
      if (gap) out += gap;
      gap = 0;
      out += x;
    }
    if (gap) out += gap;
    if (r < 7) out += '/';
  }
  return out;
}
const key = (p: Position): string => `${placement(p.squares)} ${p.white ? 'w' : 'b'} ${p.castling || '-'}`;

/** Position identity without counters and en passant, to match a FEN with a replayed game. */
export const bookKey = (fen: string): string => fen.split(' ', 3).join(' ');

/** Identities of the first positions of a game; index 0 is the starting position. */
export function openingKeys(ucis: readonly string[], plies: number): string[] {
  const p = start();
  const keys = [key(p)];
  for (const uci of ucis.slice(0, plies)) {
    advance(p, uci);
    keys.push(key(p));
  }
  return keys;
}

const fenOf = (p: Position): string => `${key(p)} ${p.ep} ${p.half} ${p.full}`;

/** The position before move `ply`, so `ply` 1 is the starting position. */
export function fenBefore(game: Pick<Game, 'ucis'>, ply: number): string {
  const p = start();
  for (const uci of game.ucis.slice(0, ply - 1)) advance(p, uci);
  return fenOf(p);
}

/** FEN after each move; index 0 is the starting position. */
export function fensOf(game: Pick<Game, 'ucis'>): string[] {
  const p = start();
  return [fenOf(p), ...game.ucis.map((uci) => { advance(p, uci); return fenOf(p); })];
}

const held = new WeakMap<Game, Step[]>();
export function stepsOf(game: Game): Step[] {
  let steps = held.get(game);
  if (!steps) {
    const p = start();
    steps = game.ucis.map((uci, i) => ({
      ply: i + 1, color: i % 2 ? 'black' : 'white', from: uci.slice(0, 2), to: uci.slice(2, 4), ...advance(p, uci),
    }));
    held.set(game, steps);
  }
  return steps;
}

/** The same game, and its review, seen by the other player. */
export const flip = (g: Game): Game => ({
  ...g, color: g.color === 'white' ? 'black' : 'white', me: g.opponent, opponent: g.me, result: g.result === 'win' ? 'loss' : g.result === 'loss' ? 'win' : 'draw',
});
export const flipReview = (r: GameReview): GameReview => ({ ...r, moves: r.theirs ?? [], theirs: r.moves, accuracy: r.theirAccuracy ?? 0, theirAccuracy: r.accuracy });
