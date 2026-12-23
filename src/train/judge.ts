import { play, positionKey } from '@/domain/chess';
import { continuations } from '@/domain/tree';
import type { Mistake, RepNode, Repertoire } from '@/domain/types';

export type Verdict =
  | { kind: 'right'; node: RepNode }
  /** In the repertoire, but another branch than the one being trained. */
  | { kind: 'other-line'; node: RepNode; san: string }
  /** Sound, but not what the repertoire plays. */
  | { kind: 'alternative'; san: string; uci: string }
  | { kind: 'mistake'; san: string; uci: string; mistake: Mistake }
  | { kind: 'off-book'; san: string; uci: string };

/** Judges a move at a position. `expected` is the next node of the line being trained. */
export function judge(rep: Repertoire, at: RepNode, expected: RepNode | undefined, uci: string, index: Map<string, string>): Verdict | null {
  const made = play(at.fen, uci);
  if (!made) return null;
  if (expected && positionKey(expected.fen) === positionKey(made.fen)) return { kind: 'right', node: expected };
  const other = continuations(rep, at, index).find((n) => n.uci === made.uci);
  if (other) return expected ? { kind: 'other-line', node: other, san: made.san } : { kind: 'right', node: other };
  const facts = at.mistakes || at.alts ? at : rep.nodes[index.get(positionKey(at.fen)) ?? ''] ?? at;
  const mistake = facts.mistakes?.find((m) => m.san === made.san);
  if (mistake) return { kind: 'mistake', san: made.san, uci: made.uci, mistake };
  if (facts.alts?.includes(made.san)) return { kind: 'alternative', san: made.san, uci: made.uci };
  return { kind: 'off-book', san: made.san, uci: made.uci };
}
