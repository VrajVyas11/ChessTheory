import { continuations, isOurTurn, positionIndex } from '@/domain/tree';
import type { Level, Line, RepNode, Repertoire } from '@/domain/types';
import { nodeCardKey, type Cards } from './srs';

/**
 * How many of their own moves the learner has to know, counted from move 1. After five the position an opening is named
 * after is on the board, and the counts of real games are still large. Later most games have left any repertoire.
 */
export const READY_MOVES = 5;

/** How often a move without a count is taken to be played where the moves beside it have one. Practice games do the same. */
const UNCOUNTED = 0.03;
/** Longer than any line. Stops a repertoire in which moves are taken back and forth. */
const MAX_PLIES = 120;

interface Spot {
  node: RepNode;
  /** Part of the games that come here, from 0 to 1. */
  share: number;
  /** Moves of the learner's side so far. */
  own: number;
  /** The opponent has had a choice, so from here on a reply without an answer counts as missing. */
  open: boolean;
}

/** Follows the games one move at a time. Move orders that meet in the same position are counted together. */
function follow(rep: Repertoire, step: (at: Spot, moves: RepNode[], mine: boolean) => Spot[]) {
  let index = indexes.get(rep);
  if (!index) indexes.set(rep, (index = positionIndex(rep)));
  let layer: Spot[] = [{ node: rep.nodes[rep.rootId]!, share: 1, own: 0, open: false }];
  for (let ply = 0; layer.length && ply < MAX_PLIES; ply++) {
    const next = new Map<string, Spot>();
    for (const at of layer) {
      for (const to of step(at, continuations(rep, at.node, index), isOurTurn(rep, at.node))) {
        const key = nodeCardKey(rep, to.node);
        const held = next.get(key);
        next.set(key, held ? { ...(held.share < to.share ? to : held), share: held.share + to.share } : to);
      }
    }
    layer = [...next.values()];
  }
}
const indexes = new WeakMap<Repertoire, Map<string, string>>();

/**
 * Shares the games out over the opponent's moves. Up to and including their first choice only games that stay in the
 * opening count, so an opening for 1.e4 isn't blamed for 1.d4. Where nothing was counted every move gets the same.
 */
function replies(at: Spot, moves: RepNode[]): Spot[] {
  const counted = moves.filter((m) => m.share);
  const sum = counted.reduce((t, m) => t + m.share!, 0);
  const whole = at.open ? Math.max(1, sum) : sum;
  return moves.map((node) => ({
    ...at, node, open: at.open || counted.length > 1,
    share: at.share * (sum ? (node.share ?? UNCOUNTED) / whole : 1 / moves.length),
  }));
}

/** How often each position with a move to find comes up in real games, by card key. */
export function reach(rep: Repertoire): Map<string, number> {
  const held = reaches.get(rep);
  if (held) return held;
  const found = new Map<string, number>();
  follow(rep, (at, moves, mine) => {
    if (!mine) return replies(at, moves);
    const key = nodeCardKey(rep, at.node);
    found.set(key, (found.get(key) ?? 0) + at.share);
    return moves.map((node) => ({ ...at, node }));
  });
  reaches.set(rep, found);
  return found;
}
const reaches = new WeakMap<Repertoire, Map<string, number>>();

export interface Gap {
  /** The position without an answer, after the opponent's move that leads to it most often. */
  node: RepNode;
  /** Part of the games that are lost to it. */
  share: number;
  /** A line that teaches the answer. */
  line: Line;
}
export interface Readiness {
  /** Part of the games in which the learner knows every answer, from 0 to 1. */
  ready: number;
  /** The same for somebody who has learned the whole level. The rest are replies the level has no answer to. */
  best: number;
  gap: Gap | null;
}

function score(rep: Repertoire, level: Level, known: (node: RepNode) => boolean) {
  let ready = 0;
  const unknown: Spot[] = [];
  follow(rep, (at, moves, mine) => {
    const here = moves.filter((m) => m.level <= level);
    // At the end of a line, and where no games were counted any more, there is nothing left to be asked.
    if (at.own === READY_MOVES || !here.length || (!mine && !moves.some((m) => m.share))) {
      ready += at.share;
      return [];
    }
    if (!mine) return replies(at, moves).filter((r) => r.node.share && r.node.level <= level);
    if (!known(at.node)) {
      unknown.push(at);
      return [];
    }
    return [{ ...at, node: here[0]!, own: at.own + 1 }];
  });
  return { ready, unknown };
}

/** Whether the repertoire says how often the opponent's moves are played. Shipped openings do; without it a score would be a guess. */
const hasCounts = (rep: Repertoire): boolean => Object.values(rep.nodes).some((n) => n.share);

/** The most that can be reached at a level. */
export const readyLimit = (rep: Repertoire, level: Level): number | null => (hasCounts(rep) ? score(rep, level, () => true).ready : null);

/** How ready the learner is for games that reach this opening, and what costs the most. `lines` are those of the level. Null without counts. */
export function readiness(rep: Repertoire, level: Level, lines: Line[], cards: Cards): Readiness | null {
  const best = readyLimit(rep, level);
  if (best === null) return null;
  const { ready, unknown } = score(rep, level, (n) => !!cards[nodeCardKey(rep, n)]);
  for (const { node, share } of unknown.sort((a, b) => b.share - a.share)) {
    // The same position may go on in a line with another move order.
    const line = lines.find((l) => l.decisions.includes(node.id))
      ?? lines.find((l) => l.decisions.some((d) => nodeCardKey(rep, rep.nodes[d]!) === nodeCardKey(rep, node)));
    if (line) return { ready, best, gap: { node, share, line } };
  }
  return { ready, best, gap: null };
}
