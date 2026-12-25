import { Chess, validateFen } from 'chess.js';
import type { PieceCode } from '@/board';
import { FILES, parsePlacement, type Placement } from '@/board/position';
import { START_FEN } from '@/domain/chess';
import type { Color, Square } from '@/domain/types';

/** A position being put together. It may be impossible; `problemOf` says why. */
export interface Setup {
  placement: Placement;
  turn: Color;
  /** Castling the user allows. Only the part that the kings and rooks still allow gets into the FEN. */
  castling: string;
  /** From a pasted FEN. Forgotten as soon as a piece moves. */
  passant: string;
  clocks: string;
}

export const CASTLING: { right: string; king: Square; rook: Square; name: string }[] = [
  { right: 'K', king: 'e1', rook: 'h1', name: 'White short' }, { right: 'Q', king: 'e1', rook: 'a1', name: 'White long' },
  { right: 'k', king: 'e8', rook: 'h8', name: 'Black short' }, { right: 'q', king: 'e8', rook: 'a8', name: 'Black long' },
];
const sideOf = (right: string) => (right < 'a' ? 'w' : 'b');
/** Whether the king and the rook are at home, so that castling could still be allowed. */
export const canCastle = (p: Placement, right: string): boolean => {
  const c = CASTLING.find((x) => x.right === right)!;
  return p.get(c.king) === `${sideOf(right)}K` && p.get(c.rook) === `${sideOf(right)}R`;
};

function placementText(p: Placement): string {
  return Array.from({ length: 8 }, (_, y) => {
    let row = '';
    let empty = 0;
    for (const file of FILES) {
      const code = p.get(`${file}${8 - y}`);
      if (!code) { empty++; continue; }
      row += (empty || '') + (code[0] === 'w' ? code[1]! : code[1]!.toLowerCase());
      empty = 0;
    }
    return row + (empty || '');
  }).join('/');
}

export function fenOf(s: Setup): string {
  const castling = CASTLING.filter((c) => s.castling.includes(c.right) && canCastle(s.placement, c.right)).map((c) => c.right).join('');
  return `${placementText(s.placement)} ${s.turn === 'white' ? 'w' : 'b'} ${castling || '-'} ${s.passant} ${s.clocks}`;
}

/** Reads a FEN. The parts after the pieces may be missing. Null when it isn't one. */
export function readFen(text: string): Setup | null {
  const [rows = '', turn = 'w', castling = '-', passant = '-', half = '0', full = '1'] = text.trim().split(/\s+/);
  const ranks = rows.split('/');
  if (ranks.length !== 8 || !/^[wb]$/.test(turn)) return null;
  const whole = (rank: string) => /^[pnbrqk1-8]+$/i.test(rank) && [...rank].reduce((n, c) => n + (Number(c) || 1), 0) === 8;
  if (!ranks.every(whole)) return null;
  const setup: Setup = {
    placement: parsePlacement(rows), turn: turn === 'w' ? 'white' : 'black', castling: castling.replace(/[^KQkq]/g, ''), passant: '-',
    clocks: `${/^\d{1,3}$/.test(half) ? Number(half) : 0} ${/^[1-9]\d{0,3}$/.test(full) ? full : 1}`,
  };
  // Only behind a pawn that can just have moved two squares.
  const [rank, pawnRank, pawn] = turn === 'w' ? ['6', '5', 'bP'] : ['3', '4', 'wP'];
  const real = passant[1] === rank && setup.placement.get(`${passant[0]}${pawnRank}`) === pawn && !setup.placement.has(passant);
  return real ? { ...setup, passant } : setup;
}

export const startSetup = (): Setup => readFen(START_FEN)!;
/** Castling is on, so that it is there once a king and a rook stand at home. */
export const emptySetup = (): Setup => ({ placement: new Map(), turn: 'white', castling: 'KQkq', passant: '-', clocks: '0 1' });

/** Changes the pieces. What only held for the position before is dropped. */
export function edit(s: Setup, change: (p: Placement) => void): Setup {
  const placement = new Map(s.placement);
  change(placement);
  return placementText(placement) === placementText(s.placement) ? s : { ...s, placement, passant: '-' };
}

const NAME = { w: 'White', b: 'Black' } as const;

/** Why nobody could play from this position, in a sentence for the user. Null when they can. */
export function problemOf(s: Setup): string | null {
  const pieces = [...s.placement];
  const kings: Partial<Record<'w' | 'b', Square>> = {};
  for (const side of ['w', 'b'] as const) {
    const own = pieces.filter(([, code]) => code[0] === side);
    const home = own.filter(([, code]) => code[1] === 'K');
    if (!home.length) return `${NAME[side]} needs a king.`;
    if (home.length > 1) return `${NAME[side]} can only have one king.`;
    if (own.filter(([, code]) => code[1] === 'P').length > 8) return `${NAME[side]} can have at most eight pawns.`;
    if (own.length > 16) return `${NAME[side]} can have at most sixteen pieces.`;
    kings[side] = home[0]![0];
  }
  if (pieces.some(([square, code]) => code[1] === 'P' && /[18]/.test(square))) return 'A pawn can\'t stand on the first or the last row.';
  const [a, b] = [kings.w!, kings.b!];
  if (Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) <= 1 && Math.abs(a.charCodeAt(1) - b.charCodeAt(1)) <= 1) return 'The kings can\'t stand next to each other.';
  const fen = fenOf(s);
  if (!validateFen(fen).ok) return 'This position isn\'t possible.';
  const chess = new Chess(fen);
  const [mover, other] = s.turn === 'white' ? ['w', 'b'] as const : ['b', 'w'] as const;
  if (!chess.isAttacked(kings[other]! as never, mover)) return null;
  return chess.isAttacked(kings[mover]! as never, other) ? 'Both kings are in check.' : `${NAME[other]} is in check, so it has to be ${NAME[other]}'s move.`;
}

export const PIECES: PieceCode[] = ['K', 'Q', 'R', 'B', 'N', 'P'].map((kind) => `w${kind}` as PieceCode);
