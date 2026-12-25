import { moveNumber } from '@/domain/chess';
import type { RepNode, Repertoire } from '@/domain/types';
import { glyphs, moveLabel } from '@/shared';
import { sideName } from '@/store';
import { isMine, type Branch } from './map';
import type { BranchProgress } from './progress';

export const percent = (share: number): string => (share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);
export const count = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`;
export const opponent = (rep: Repertoire): string => sideName(rep.color === 'white' ? 'black' : 'white');

/** With its number for White's moves and for the first of a stretch: "4.f4", "Bg7". */
export const inLine = (n: RepNode, first: boolean): string => `${first || n.ply % 2 === 1 ? moveNumber(n.ply) : ''}${n.san}${glyphs(n)}`;

/** A branch as the map shows it: the opponent's move, the answer to it, and the forced moves after that. */
export function parts(rep: Repertoire, b: Branch): { theirs?: RepNode; mine?: RepNode; rest: RepNode[] } {
  const [one, two] = b.moves;
  if (!one) return { rest: [] };
  if (isMine(rep, one)) return { mine: one, rest: b.moves.slice(1) };
  return two ? { theirs: one, mine: two, rest: b.moves.slice(2) } : { theirs: one, rest: [] };
}

export function learnedText(b: Branch, p: BranchProgress): string {
  if (p.total <= 1 && b.lines === 1) return p.state === 'learned' ? 'Learned' : p.state === 'learning' ? 'Partly learned' : 'Not started';
  if (p.learned === p.total && p.total) return `All ${p.total} lines learned`;
  return p.learned ? `${p.learned} of ${p.total} lines learned` : `${count(b.lines, 'line')}, none learned yet`;
}

export function weakText(n: number): string {
  return `${count(n, 'move')} missed before`;
}

/** The whole branch in words, for screen readers. */
export function spoken(rep: Repertoire, b: Branch, p: BranchProgress, weak: number): string {
  const { theirs, mine } = parts(rep, b);
  const share = !theirs?.share ? '' : `, ${percent(theirs.share)}`;
  return [
    !b.moves.length && 'Start',
    theirs && `${opponent(rep)} plays ${moveLabel(theirs)}${share}`,
    mine && `You ${theirs ? 'answer' : 'play'} ${moveLabel(mine)}`,
    b.chapter, learnedText(b, p), weak > 0 && weakText(weak),
  ].filter(Boolean).join('. ');
}

/** Who is better, from White's score in centipawns. */
export function verdict(cp: number): string {
  const side = cp > 0 ? 'White' : 'Black';
  const by = Math.abs(cp);
  if (by < 30) return 'About equal';
  if (by < 90) return `${side} is slightly better`;
  return by < 250 ? `${side} is better` : `${side} is winning`;
}
