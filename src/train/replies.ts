import { childrenOf } from '@/domain/tree';
import type { RepNode, Repertoire } from '@/domain/types';

const KEY = 'chess-theory:replies';
/** About forty games. */
const KEPT = 400;
const UNCOUNTED = 0.03;

/** The opponent's moves of earlier practice games, the newest last. */
function read(): Record<string, string[]> {
  try {
    const held: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return held && typeof held === 'object' && !Array.isArray(held) ? held as Record<string, string[]> : {};
  } catch { return {}; }
}
export function repliesOf(repId: string): string[] {
  const list = read()[repId];
  return Array.isArray(list) ? list : [];
}
export function keepReply(repId: string, nodeId: string): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [repId]: [...repliesOf(repId), nodeId].slice(-KEPT) })); } catch { /* Then the games may repeat a little more. */ }
}

/**
 * The opponent's move in a practice game. Over many games each move comes up as often as people play it, but a move that
 * has had its turn waits for the others, so two games in a row are rarely the same.
 */
export function freshReply(rep: Repertoire, nodeId: string, allowed: (n: RepNode) => boolean, before: readonly string[], random = Math.random): RepNode | null {
  const kids = childrenOf(rep, nodeId).filter(allowed);
  const played = kids.map((k) => before.filter((id) => id === k.id).length);
  const games = played.reduce((a, b) => a + b, 0);
  const shares = kids.map((k) => Math.max(k.share ?? 0, UNCOUNTED));
  const sum = shares.reduce((a, b) => a + b, 0);
  // How far a move is behind its share, counting the game that is being played.
  const weights = shares.map((x, i) => Math.max((x / sum) * (games + 1) - played[i]!, (x / sum) * 0.03));
  let x = random() * weights.reduce((a, b) => a + b, 0);
  for (const [i, k] of kids.entries()) if ((x -= weights[i]!) <= 0) return k;
  return kids.at(-1) ?? null;
}
