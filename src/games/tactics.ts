import { Chess, type Color as Side, type Move, type PieceSymbol, type Square } from 'chess.js';
import { play, type Played } from '@/domain/chess';

/** Plain facts about pieces and captures, read off the board with the rules engine. No opinions. */

export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const other = (side: Side): Side => (side === 'w' ? 'b' : 'w');
export const sideToMove = (fen: string): Side => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

/** Material balance for one side. */
export function material(fen: string, side: Side): number {
  let sum = 0;
  for (const c of fen.split(' ', 1)[0]!) {
    const type = c.toLowerCase() as PieceSymbol;
    if (type in VALUE && type !== 'k') sum += (c === type ? 'b' : 'w') === side ? VALUE[type] : -VALUE[type];
  }
  return sum;
}

/**
 * The legal captures of the side to move, on one square or on all. Writing out a move is what costs time in the rules
 * engine, so only the pieces that attack something are asked.
 */
export function capturesIn(fen: string, target?: string): Move[] {
  const chess = new Chess(fen);
  const side = chess.turn();
  const passing = fen.split(' ')[3]!;
  const wanted = target ? [target] : [...chess.board().flat().flatMap((p) => (p && p.color !== side ? [p.square as string] : [])), ...(passing === '-' ? [] : [passing])];
  const from = new Set(wanted.flatMap((square) => chess.attackers(square as Square, side)));
  return [...from].flatMap((square) => chess.moves({ square, verbose: true })).filter((m) => m.captured && (!target || m.to === target));
}

/** What the side to move wins by taking on this square, when both sides stop as soon as it stops paying. */
export function exchangeOn(fen: string, target: string): number {
  const takes = capturesIn(fen, target);
  if (!takes.length) return 0;
  const m = takes.reduce((a, b) => (VALUE[b.piece] < VALUE[a.piece] ? b : a));
  return Math.max(0, VALUE[m.captured!] + promoted(m.promotion) - exchangeOn(m.after, target));
}
const promoted = (p?: PieceSymbol): number => (p ? VALUE[p] - 1 : 0);

/** What a capture wins once the exchange on its square is over. Zero for other moves. */
export const gainOf = (p: Played): number =>
  (p.move.captured ? VALUE[p.move.captured] + promoted(p.move.promotion) - exchangeOn(p.fen, p.move.to) : 0);

/** The most the side to move can win with one capture. */
export function bestCapture(fen: string): number {
  return Math.max(0, ...capturesIn(fen).map((m) => gainOf({ san: m.san, uci: m.lan, fen: m.after, move: m })));
}

const LOOK_AHEAD = 8;
/** Plays the engine's line up to a point where no exchange is left hanging. */
export function quietLine(fen: string, line: readonly string[]): Played[] {
  const out: Played[] = [];
  let at = fen;
  for (const uci of line.slice(0, LOOK_AHEAD)) {
    const p = play(at, uci);
    if (!p) break;
    out.push(p);
    at = p.fen;
  }
  return quietPart(out);
}
/** The line without the moves at its end that leave an exchange hanging. */
export function quietPart(line: readonly Played[]): Played[] {
  const out = [...line];
  while (out.length && exchangeOn(out.at(-1)!.fen, out.at(-1)!.move.to) > 0) out.pop();
  return out;
}

export const attackers = (fen: string, square: string, side: Side): string[] => new Chess(fen).attackers(square as Square, side);
export const kingSquare = (fen: string, side: Side): string => new Chess(fen).findPiece({ type: 'k', color: side })[0]!;

export interface Target { square: string; type: PieceSymbol }
/** Enemy pieces a piece on `from` attacks and that are worth attacking: the king, dearer pieces and undefended ones. */
export function targetsOf(fen: string, from: string): Target[] {
  const chess = new Chess(fen);
  const attacker = chess.get(from as Square);
  if (!attacker) return [];
  return chess.board().flat().flatMap((p) => {
    if (!p || p.color === attacker.color || !chess.attackers(p.square, attacker.color).includes(from as Square)) return [];
    const loose = p.type !== 'p' && !chess.attackers(p.square, p.color).length;
    return p.type === 'k' || VALUE[p.type] > VALUE[attacker.type] || loose ? [{ square: p.square, type: p.type }] : [];
  });
}

/** The enemy piece a line piece on `from` pins, and the king or queen behind it. */
export function pinBy(fen: string, from: string): { pinned: Target; behind: Target } | null {
  const chess = new Chess(fen);
  const slider = chess.get(from as Square);
  if (!slider || !'brq'.includes(slider.type)) return null;
  const [f, r] = [from.charCodeAt(0) - 97, Number(from[1]) - 1];
  for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    if (slider.type === 'b' ? !(df && dr) : slider.type === 'r' && df && dr) continue;
    const met: Target[] = [];
    for (let x = f + df, y = r + dr; x >= 0 && x < 8 && y >= 0 && y < 8 && met.length < 2; x += df, y += dr) {
      const square = 'abcdefgh'[x]! + (y + 1);
      const p = chess.get(square as Square);
      if (!p) continue;
      if (p.color === slider.color) break;
      met.push({ square, type: p.type });
    }
    const [pinned, behind] = met;
    if (pinned && behind && pinned.type !== 'k' && VALUE[behind.type] >= 9 && VALUE[behind.type] > VALUE[pinned.type]) return { pinned, behind };
  }
  return null;
}
