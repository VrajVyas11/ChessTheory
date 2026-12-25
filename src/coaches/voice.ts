import { Chess, type Square } from 'chess.js';
import type { MoveReview } from '@/games';
import { LINES, type LinePiece, type Situation } from './lines';
import { seedOf } from './phrase';
import type { ReviewedMove } from './review';
import type { CoachId } from './types';

/** Something a coach may talk about. */
export interface Moment {
  situation: Situation;
  /** Names the moment, so that a panel that is drawn again gets the same line. */
  key: string | number;
  /** A piece that was really lost or left hanging, for the few lines that name one. */
  piece?: LinePiece | null;
}

/** Every move gets a word. Only the question for the next one mostly passes in silence, because the praise for the last one is still being said. */
const EVERY: Partial<Record<Situation, number>> = { ask: 4 };

const chosen = new Map<string, string | null>();
const recent: string[] = [];
let quiet = 99;

/** A line this coach hasn't used lately, or the one that was used longest ago. */
function pick(coach: CoachId, { situation, key, piece }: Moment): string {
  const lines = LINES[coach][situation];
  const name = (i: number) => `${coach}/${situation}-${i}`;
  const seed = seedOf(`${situation} ${key}`);
  const fits = lines.map((_, i) => i).filter((i) => !lines[i]!.includes('{piece}') || piece);
  // The line with the piece fits this moment best, so it gets every second turn.
  const exact = piece && seed % 2 === 0 ? fits.filter((i) => lines[i]!.includes('{piece}')) : [];
  const fresh = (list: number[]) => list.filter((i) => !recent.includes(name(i)));
  const list = [fresh(exact), fresh(fits)].find((x) => x.length) ?? [...fits].sort((a, b) => recent.lastIndexOf(name(a)) - recent.lastIndexOf(name(b))).slice(0, 1);
  const i = list[(seed >>> 1) % list.length]!;
  recent.push(name(i));
  if (recent.length > 60) recent.shift();
  return lines[i]!.includes('{piece}') ? `${name(i)}-${piece}` : name(i);
}

/** The recorded line for a moment, or null when this one passes in silence. The same moment always gets the same answer. */
export function lineFor(coach: CoachId, moment: Moment): string | null {
  const key = `${coach} ${moment.situation} ${moment.key}`;
  const known = chosen.get(key);
  if (known !== undefined) return known;
  if (chosen.size > 300) chosen.clear();
  const speaks = quiet + 1 >= (EVERY[moment.situation] ?? 1);
  const id = speaks ? pick(coach, moment) : null;
  quiet = speaks ? 0 : quiet + 1;
  chosen.set(key, id);
  return id;
}

/** A line in any case, for somebody who has just asked to hear one. */
export const anyLine = (coach: CoachId, moment: Moment): string => lineFor(coach, moment) ?? pick(coach, moment);

let hellos = 0;
/** Who they are, in their own voice. The next press gives the next one. */
export const helloOf = (coach: CoachId): string => `${coach}/hello-${hellos++ % LINES[coach].hello.length}`;

/** The words of a line, by its id. */
export function wordsOf(id: string): string {
  const [, coach, situation, index, piece] = /^(\w+)\/([\w-]+?)-(\d+)(?:-(\w+))?$/.exec(id) ?? [];
  return LINES[coach as CoachId]?.[situation as Situation]?.[Number(index)]?.replace('{piece}', piece ?? '') ?? '';
}

const TYPES: Record<string, LinePiece | undefined> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

/** The piece that a move left without any cover, and that the reply simply takes. */
function hung(m: MoveReview, fens: readonly string[]): LinePiece | null {
  if (!m.causes.includes('hung-piece') || !m.reply) return null;
  const board = new Chess(fens[m.ply]!);
  const square = m.reply.uci.slice(2, 4) as Square;
  const piece = board.get(square);
  return piece && !board.attackers(square, piece.color).length ? TYPES[piece.type] ?? null : null;
}

/** What to say about a move of a reviewed game. Null in a game between other people, where no side is the user's. */
export function moveMoment({ game, m, cls, fens }: ReviewedMove): Moment | null {
  if (game.foreign) return null;
  const mine = (m.ply % 2 ? 'white' : 'black') === game.color;
  const key = `${game.id} ${m.ply}`;
  if (game.sans[m.ply - 1]?.endsWith('#')) return { situation: mine ? 'won' : 'lost', key };
  return { situation: `${mine ? 'my' : 'their'}-${cls}`, key, piece: hung(m, fens()) };
}

/** What to say about a whole game, by the accuracy of the user's moves. */
export const accuracyMoment = (accuracy: number, key: string): Moment => ({ situation: accuracy >= 85 ? 'accuracy-high' : accuracy >= 70 ? 'accuracy-middle' : 'accuracy-low', key });
