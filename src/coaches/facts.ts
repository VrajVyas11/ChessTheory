import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { play } from '@/domain/chess';
import { explainMove } from '@/domain/explain';
import { structureOf } from '@/domain/structure';
import type { Color, RepNode } from '@/domain/types';

const NAMES: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const WORTH = 'pnbrqk';

/** The facts of `explainMove` that are about an attack or a line, the most urgent first. */
const HITS = [
  /no legal escape|attacks? the king/, /attacks the/, /opens an attack/, /pins the/, /lines up/, /wing occupied by the king/,
  /challenges/, /clears a diagonal/, /without any pawns/, /long diagonal/,
];

const known = new Map<string, string | null>();

/** What a move attacks or opens, read off the position. Kept, because a panel is drawn many times for one move. */
export function attackOf(fenBefore: string, uci: string): string | null {
  const key = `${fenBefore} ${uci}`;
  if (!known.has(key)) {
    if (known.size > 200) known.clear();
    known.set(key, findAttack(fenBefore, uci));
  }
  return known.get(key)!;
}

function findAttack(fenBefore: string, uci: string): string | null {
  // Getting out of check frees the other pieces, which is not an attack that the move opens.
  const evades = new Chess(fenBefore).isCheck();
  const points = (explainMove(fenBefore, uci)?.points ?? []).filter((p) => !evades || !/opens an attack/.test(p));
  for (const hit of HITS) {
    const found = points.find((p) => hit.test(p));
    if (found) return found.replace(/^Moving away opens/, 'This opens');
  }
  return aimOf(fenBefore, uci);
}

/** Pieces the moved piece bears on, also when they are defended, or else the free centre squares it covers. */
function aimOf(fenBefore: string, uci: string): string | null {
  const made = play(fenBefore, uci);
  if (!made || made.move.piece === 'k') return null;
  const { color, to, piece, promotion } = made.move;
  const board = new Chess(made.fen);
  const covers = (square: Square) => board.attackers(square, color).includes(to);
  const name = `The ${NAMES[promotion ?? piece]} on ${to}`;
  const targets = board.board().flat().filter((p) => p && p.color !== color && covers(p.square))
    .sort((a, b) => WORTH.indexOf(b!.type) - WORTH.indexOf(a!.type)).slice(0, 2);
  if (targets.length) return `${name} attacks ${targets.map((p) => `the ${NAMES[p!.type]} on ${p!.square}`).join(' and ')}.`;
  const centre = (['d4', 'e4', 'd5', 'e5'] as Square[]).filter((sq) => sq !== to && !board.get(sq) && covers(sq));
  return centre.length ? `${name} covers ${centre.join(' and ')}.` : null;
}

const FILES = 'cdef';
/** The sixteen squares in the middle, the inner four first. */
const MIDDLE = ['d4', 'e4', 'd5', 'e5', ...[3, 4, 5, 6].flatMap((rank) => [...FILES].map((f) => `${f}${rank}`)).filter((sq) => !/[de][45]/.test(sq))] as Square[];

/** What a move takes, which squares in the middle its piece covers now, and which it lets go of. Null when nothing is let go or taken. */
export function tradeOf(fenBefore: string, uci: string): string | null {
  const made = play(fenBefore, uci);
  if (!made || made.move.promotion || /[kq]/.test(made.move.flags)) return null;
  const { color, from, to, piece, captured } = made.move;
  const [was, now] = [new Chess(fenBefore), new Chess(made.fen)];
  const covered = (board: Chess, at: Square) => MIDDLE.filter((sq) => board.attackers(sq, color).includes(at));
  const [before, after] = [covered(was, from), covered(now, to)];
  const gained = after.filter((sq) => !before.includes(sq)).slice(0, 2);
  const left = before.filter((sq) => !after.includes(sq) && sq !== to).slice(0, 2);
  const takes = captured ? `takes the ${NAMES[captured]} on ${to}` : null;
  const gains = gained.length ? `now covers ${gained.join(' and ')}` : null;
  const lets = left.length ? `no longer covers ${left.join(' and ')}` : null;
  if (!lets && !takes) return null;
  const parts = [takes, gains, lets].filter((x): x is string => !!x);
  return `The ${NAMES[piece]} ${parts.length > 2 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts.join(' and ')}.`;
}

/** What to work towards in this position, if its pawns form a known structure. */
export function planOf(fen: string, me: Color, seed: number): string | null {
  const guide = structureOf(fen, me);
  return guide?.name ? guide.plans[Math.abs(seed) % guide.plans.length]?.text ?? null : null;
}

/** Leaves a sentence out when it names the move that is still to be found, or its square. */
export function unlessAnswer(text: string | null | undefined, answer: Pick<RepNode, 'san' | 'uci'> | undefined): string | null {
  if (!text) return null;
  if (!answer) return text;
  const words = text.split(/[^\w=+#-]+/);
  return [answer.san.replace(/[+#]$/, ''), answer.uci.slice(2, 4)].some((x) => words.some((w) => w.replace(/[+#]$/, '') === x)) ? null : text;
}

/** "22%", as the other screens round it. */
export const percent = (share: number): string => `${Math.max(1, Math.round(share * 100))}%`;
export const clubPlayers = (share: number): string => (share >= 0.995 ? 'nearly all club players' : share < 0.01 ? 'fewer than 1% of club players' : `${percent(share)} of club players`);
export const pawns = (cp: number): string => `${(cp / 100).toFixed(1)} pawns`;
export const sentence = (text: string): string => text[0]!.toUpperCase() + text.slice(1);
