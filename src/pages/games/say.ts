import { formatScore } from '@/domain/chess';
import type { Color } from '@/domain/types';
import { chanceFor, classOf, withoutAnswer, type Game, type MoveClass, type MoveReview } from '@/games';
import { sideName } from '@/store';

const VERDICT: Record<MoveClass, string> = {
  brilliant: 'is brilliant', great: 'is a great move', best: 'is the best move', excellent: 'is excellent', good: 'is a good move', book: 'is a book move',
  forced: 'is forced', inaccuracy: 'is an inaccuracy', mistake: 'is a mistake', miss: 'is a miss', blunder: 'is a blunder',
};
export const headline = (san: string, cls: MoveClass): string => `${san} ${VERDICT[cls]}`;

/** How the game stands, in words. */
export function standing(cp: number, mate?: number | null): string {
  if (mate) return `${mate > 0 ? 'White' : 'Black'} mates in ${Math.abs(mate)}`;
  const size = Math.abs(cp);
  if (size < 50) return 'The position is about level';
  const side = cp > 0 ? 'White' : 'Black';
  return size < 150 ? `${side} is a little better` : size < 350 ? `${side} is clearly better` : `${side} is winning`;
}

/** What the card says about a move. The better move stays out of it until it is asked for. */
export function explanation(game: Game, m: MoveReview, mate: number | null | undefined, reveal: boolean): string {
  const san = game.sans[m.ply - 1]!;
  const cls = classOf(m);
  const mover: Color = m.ply % 2 ? 'white' : 'black';
  const now = `${standing(m.after, mate)}.`;
  switch (cls) {
    case 'brilliant': return `It gives up ${m.gave ?? 'material'}, and the position holds whether or not it is taken. ${now}`;
    case 'great': return m.second ? `It is the only move that ${chanceFor(mover, m.after) >= 70 ? `keeps ${sideName(mover)} winning` : `holds the game for ${sideName(mover)}`}. The next best, ${m.second.san}, comes to ${formatScore(m.second.cp)}. ${now}` : now;
    case 'book': return game.opening ? `Known theory: ${game.opening.name}.` : 'Known opening theory.';
    case 'forced': return `It is the only legal move. ${now}`;
    case 'best': return san.endsWith('#') ? 'Checkmate.' : now;
    case 'excellent': return `It is about as strong as the engine’s first choice. ${now}`;
    case 'good': return `It is sound, though there was a slightly better move. ${now}`;
    default: return onMove(m, san, reveal);
  }
}

function onMove(m: MoveReview, san: string, reveal: boolean): string {
  // Without the better move, "You played Bg5" can be all that is left, and that says nothing.
  const left = reveal ? m.why : withoutAnswer(m.why, m.best.san);
  const full = /^(You|White|Black) played \S+\.$/.test(left) ? '' : left;
  const text = full.startsWith(`${san} `) ? `It ${full.slice(san.length + 1)}` : full;
  if (text) return text;
  if (m.causes.includes('missed-mate')) return 'There was a forced checkmate here.';
  if (m.causes.includes('missed-capture')) return 'There was a piece to win here.';
  return `The score goes from ${formatScore(m.before)} to ${formatScore(m.after)}.`;
}
