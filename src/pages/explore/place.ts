import { play, playLine, positionKey, type Played } from '@/domain/chess';
import { addLine, annotate, childrenOf, isOurTurn, pathTo, promote } from '@/domain/tree';
import type { Mistake, RepNode, Repertoire, Shapes } from '@/domain/types';

/** Where the user is: a move of the repertoire, and possibly a line of new moves tried out from one. Pure functions, no React. */

export interface ScratchMove { san: string; uci: string; fen: string; ply: number; shapes?: Shapes }
export interface Scratch {
  /** The repertoire move the new line starts from. */
  baseId: string;
  moves: ScratchMove[];
  /** How many of the moves are on the board. */
  at: number;
  /** Set when the line shows a common mistake and its refutation. */
  mistake?: Mistake;
  /** The remaining moves play by themselves. */
  playing?: boolean;
}
export interface Place {
  nodeId: string;
  /** The furthest move visited on this branch, so that "next" retraces the way back. */
  tipId: string;
  /** Kept while the user looks elsewhere in the repertoire. */
  scratch: Scratch | null;
}
type Index = Map<string, string>;

export const nodeAt = (rep: Repertoire, place: Place): RepNode => rep.nodes[place.nodeId] ?? rep.nodes[rep.rootId]!;

/** The scratch line, unless the move it starts from has been deleted. */
export const scratchOf = (rep: Repertoire, place: Place): Scratch | null =>
  place.scratch && rep.nodes[place.scratch.baseId] ? place.scratch : null;

/** The scratch move on the board, if any. */
export function scratchMoveAt(rep: Repertoire, place: Place): ScratchMove | null {
  const scratch = scratchOf(rep, place);
  return scratch && scratch.baseId === nodeAt(rep, place).id ? scratch.moves[scratch.at - 1] ?? null : null;
}

/** The node where study of this position continues when `node` itself is not that place. */
export function twinOf(rep: Repertoire, node: RepNode, index: Index): RepNode | null {
  const marked = node.transposesTo ? rep.nodes[node.transposesTo] : undefined;
  if (marked && marked.id !== node.id) return marked;
  if (node.children.length) return null;
  const twin = rep.nodes[index.get(positionKey(node.fen)) ?? ''];
  return twin && twin.id !== node.id && twin.children.length ? twin : null;
}

export function movesFrom(rep: Repertoire, node: RepNode, index: Index): RepNode[] {
  if (node.children.length) return childrenOf(rep, node.id);
  const twin = twinOf(rep, node, index);
  return twin ? childrenOf(rep, twin.id) : [];
}

export const mistakesAt = (rep: Repertoire, node: RepNode, index: Index): Mistake[] =>
  node.mistakes ?? twinOf(rep, node, index)?.mistakes ?? [];

const onPath = (rep: Repertoire, id: string, tipId: string): boolean => {
  for (let n = rep.nodes[tipId]; n; n = n.parentId === null ? undefined : rep.nodes[n.parentId]) if (n.id === id) return true;
  return false;
};

export function goTo(rep: Repertoire, place: Place, id: string): Place {
  if (!rep.nodes[id]) return place;
  const scratch = place.scratch && { ...place.scratch, at: 0, playing: false };
  return { nodeId: id, tipId: onPath(rep, id, place.tipId) ? place.tipId : id, scratch };
}

const seek = (place: Place, scratch: Scratch, at: number): Place => ({ ...place, nodeId: scratch.baseId, scratch: { ...scratch, at, playing: false } });

export type Step = 'next' | 'prev' | 'first' | 'last' | 'up' | 'down';

/** Returns the same object when there is nowhere to go. */
export function step(rep: Repertoire, place: Place, to: Step): Place {
  const node = nodeAt(rep, place);
  const held = scratchOf(rep, place);
  const scratch = held?.baseId === node.id ? held : null;
  const at = scratch?.at ?? 0;
  switch (to) {
    case 'prev':
      if (scratch && at > 0) return seek(place, scratch, at - 1);
      return node.parentId === null ? place : goTo(rep, place, node.parentId);
    case 'next': {
      if (scratch) return at < scratch.moves.length ? seek(place, scratch, at + 1) : place;
      const next = nextOf(rep, node, place.tipId);
      return next ? goTo(rep, place, next.id) : place;
    }
    case 'first':
      return node.parentId === null && at === 0 ? place : goTo(rep, place, rep.rootId);
    case 'last': {
      if (scratch) return at < scratch.moves.length ? seek(place, scratch, scratch.moves.length) : place;
      let last = node;
      for (let n: RepNode | undefined = node; n; n = nextOf(rep, n, place.tipId)) last = n;
      return last === node ? place : goTo(rep, place, last.id);
    }
    default: {
      if (at > 0 || node.parentId === null) return place;
      const siblings = rep.nodes[node.parentId]!.children;
      if (siblings.length < 2) return place;
      const i = siblings.indexOf(node.id) + (to === 'down' ? 1 : -1);
      return goTo(rep, place, siblings[(i + siblings.length) % siblings.length]!);
    }
  }
}

function nextOf(rep: Repertoire, node: RepNode, tipId: string): RepNode | undefined {
  const id = node.children.length > 1 ? node.children.find((c) => onPath(rep, c, tipId)) : undefined;
  return rep.nodes[id ?? node.children[0] ?? ''];
}

const toScratch = (p: Played, ply: number): ScratchMove => ({ san: p.san, uci: p.uci, fen: p.fen, ply });

/** Plays a move: along the repertoire when it is in there, otherwise on a scratch line. Null when illegal. */
export function playMove(rep: Repertoire, place: Place, uci: string, index: Index): Place | null {
  const node = nodeAt(rep, place);
  const held = scratchOf(rep, place);
  const scratch = held?.baseId === node.id ? held : null;
  const from = scratchMoveAt(rep, place) ?? node;
  const made = play(from.fen, uci);
  if (!made) return null;
  if (scratch?.moves[scratch.at]?.uci === made.uci) return seek(place, scratch, scratch.at + 1);
  if (scratch && scratch.at > 0) {
    const moves = [...scratch.moves.slice(0, scratch.at), toScratch(made, from.ply + 1)];
    return seek(place, { ...scratch, moves }, moves.length);
  }
  const known = movesFrom(rep, node, index).find((n) => n.uci === made.uci);
  if (known) return goTo(rep, place, known.id);
  return { ...place, nodeId: node.id, scratch: { baseId: node.id, moves: [toScratch(made, node.ply + 1)], at: 1 } };
}

/** Puts a common mistake on the board; the refutation follows by itself. */
export function showMistake(place: Place, node: RepNode, mistake: Mistake): Place {
  const moves = playLine(node.fen, [mistake.san, ...mistake.line]).map((p, i) => toScratch(p, node.ply + 1 + i));
  if (!moves.length) return place;
  return { ...place, nodeId: node.id, scratch: { baseId: node.id, moves, at: 1, mistake, playing: moves.length > 1 } };
}

/** Reads ?node= and &try= from the address. */
export function arrive(rep: Repertoire, params: URLSearchParams, index: Index): Place {
  const asked = params.get('node');
  const node = rep.nodes[asked ?? ''] ?? rep.nodes[rep.rootId]!;
  const place: Place = { nodeId: node.id, tipId: node.id, scratch: null };
  const uci = params.get('try');
  const made = uci && (!asked || asked === node.id) ? play(node.fen, uci) : null;
  if (!made) return place;
  const mistake = mistakesAt(rep, node, index).find((m) => m.san === made.san);
  return mistake ? showMistake(place, node, mistake) : playMove(rep, place, made.uci, index) ?? place;
}

/** The repertoire side would have a second answer to a position it already answers. */
export interface Clash { newId: string; san: string; ply: number; held: RepNode[] }
export interface SavePlan { rep: Repertoire; ids: string[]; added: number; clashes: Clash[] }

/**
 * Works out what saving the scratch line does. Where the line reaches a position that is studied
 * elsewhere, the moves go there, so one position never ends up with two separate trees.
 */
export function planSave(rep: Repertoire, scratch: Scratch, index: Index): SavePlan {
  const plan: SavePlan = { rep, ids: [], added: 0, clashes: [] };
  let at = scratch.baseId;
  for (const m of scratch.moves) {
    const node = plan.rep.nodes[at];
    if (!node) break;
    const home = node.children.length ? node : twinOf(plan.rep, node, index) ?? node;
    const made = addLine(plan.rep, home.id, [m.uci]);
    if (made.id === home.id) break;
    if (made.added && isOurTurn(rep, home)) {
      const held = answersTo(rep, home.fen);
      if (held.length && !held.some((n) => n.uci === m.uci)) plan.clashes.push({ newId: made.id, san: m.san, ply: home.ply + 1, held });
    }
    plan.rep = made.added && m.shapes ? annotate(made.rep, made.id, { shapes: m.shapes }) : made.rep;
    plan.added += made.added;
    plan.ids.push(made.id);
    at = made.id;
  }
  return plan;
}

export const withMainMoves = (plan: SavePlan): Repertoire => plan.clashes.reduce((r, c) => promote(r, c.newId), plan.rep);

/** Every different move the repertoire plays in this position, wherever it comes up. */
function answersTo(rep: Repertoire, fen: string): RepNode[] {
  const key = positionKey(fen);
  const out = new Map<string, RepNode>();
  for (const n of Object.values(rep.nodes)) {
    if (n.children.length && positionKey(n.fen) === key) for (const c of childrenOf(rep, n.id)) if (!out.has(c.uci)) out.set(c.uci, c);
  }
  return [...out.values()];
}

/** The last move on the way to `id` that also exists in `other`. */
export const survivor = (rep: Repertoire, id: string, other: Repertoire): string =>
  pathTo(rep, id).findLast((n) => other.nodes[n.id])?.id ?? other.rootId;
