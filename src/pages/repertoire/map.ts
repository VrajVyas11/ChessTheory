import { turnOf } from '@/domain/chess';
import type { Level, Line, RepNode, Repertoire } from '@/domain/types';
import { shortChapter } from '@/shared';

/**
 * A stretch of moves without a choice in it: usually one move of the opponent, the learner's answer, and whatever
 * follows by force. Where the moves split, each way on is a branch of its own.
 */
export interface Branch {
  /** Id of its first move, or of the first position. */
  id: string;
  parentId: string | null;
  depth: number;
  /** Empty for the first position. */
  moves: RepNode[];
  children: string[];
  /** Index of its first line in the level's list, and how many lines it holds. */
  first: number;
  lines: number;
  /** Name of the chapter that begins here. */
  chapter: string | null;
  /** The line ends in a position that is studied elsewhere, first in this line (index). */
  joins: { nodeId: string; line: number } | null;
}

export interface RepertoireMap {
  rootId: string;
  branches: Map<string, Branch>;
  /** The branch each move of the level lies in. */
  home: Map<string, string>;
  /** Where each chapter's name stands. */
  chapterAt: Map<string, string>;
}

/** `lines` are the level's lines in tree order, from `getLines(rep, level)`. */
export function buildMap(rep: Repertoire, lines: Line[], level: Level): RepertoireMap {
  const branches = new Map<string, Branch>();
  const home = new Map<string, string>();
  const chapterAt = new Map<string, string>();
  const starts = new Map(rep.chapters.map((c) => [c.nodeId, c]));
  const names = new Map(rep.chapters.map((c) => [c.id, shortChapter(c.name)]));
  const next = (id: string) => rep.nodes[id]!.children.filter((c) => (rep.nodes[c]?.level ?? 9) <= level);
  let reached = 0;

  const walk = (id: string, parentId: string | null, depth: number): Branch => {
    const branch: Branch = { id, parentId, depth, moves: [], children: [], first: reached, lines: 0, chapter: null, joins: null };
    branches.set(id, branch);
    home.set(id, id);
    let kids = next(id);
    if (parentId !== null) {
      branch.moves.push(rep.nodes[id]!);
      while (kids.length === 1) {
        branch.moves.push(rep.nodes[kids[0]!]!);
        home.set(kids[0]!, id);
        kids = next(kids[0]!);
      }
    }
    branch.children = kids;
    if (kids.length) kids.forEach((k) => walk(k, id, depth + 1));
    else if (parentId !== null) reached++;
    branch.lines = reached - branch.first;
    return branch;
  };
  walk(rep.rootId, null, 0);

  for (const b of branches.values()) {
    const target = b.children.length ? undefined : b.moves.at(-1)?.transposesTo;
    const there = target && home.get(target);
    if (target && there && there !== b.id) b.joins = { nodeId: target, line: branches.get(there)!.first };
  }

  // Some chapters only collect what their neighbours leave over. Their name stands on the first of those branches, not on the move they
  // all share. A chapter named after its move, like "Classical: 4.Nf3", or with most of the lines there, has it where it starts.
  const nameFrom = (b: Branch, above: string | null, beside: Set<string>) => {
    const held = new Map<string | null, number>();
    for (const l of lines.slice(b.first, b.first + b.lines)) held.set(l.chapterId, (held.get(l.chapterId) ?? 0) + 1);
    const only = held.size === 1 ? [...held.keys()][0]! : null;
    let here = above;
    if (b.parentId === null) here = only;
    else {
      const start = b.moves.flatMap((n) => starts.get(n.id) ?? []).filter((c) => names.get(c.id) !== c.name || (held.get(c.id) ?? 0) * 2 >= b.lines).at(-1);
      const id = start?.id ?? only;
      if (id && id !== above) {
        const name = names.get(id) ?? null;
        if (!beside.has(id) && name !== names.get(above ?? '')) b.chapter = name;
        beside.add(id);
        if (!chapterAt.has(id)) chapterAt.set(id, b.id);
        here = id;
      }
    }
    const together = new Set<string>();
    b.children.forEach((c) => nameFrom(branches.get(c)!, here, together));
  };
  nameFrom(branches.get(rep.rootId)!, null, new Set());
  return { rootId: rep.rootId, branches, home, chapterAt };
}

/** True for a move the learner has to find. */
export const isMine = (rep: Repertoire, move: RepNode): boolean => turnOf(move.fen) !== rep.color;

/** The move that stands for a branch: the learner's answer in it, or its first move when there is none. */
export const keyMove = (rep: Repertoire, b: Branch): string =>
  b.moves[0] ? (b.moves.slice(0, 2).find((m) => isMine(rep, m)) ?? b.moves[0]).id : b.id;

/** From the first position to the branch, which is left out. */
export function above(map: RepertoireMap, id: string): string[] {
  const out: string[] = [];
  for (let b = map.branches.get(id); b?.parentId != null; b = map.branches.get(b.parentId)) out.unshift(b.parentId);
  return out;
}

/** The branch of a move, or of the last move before it that this level has. */
export function branchAt(rep: Repertoire, map: RepertoireMap, nodeId: string | null): { branch: Branch; nodeId: string } {
  for (let n = rep.nodes[nodeId ?? '']; n; n = rep.nodes[n.parentId ?? '']) {
    const id = map.home.get(n.id);
    if (id) return { branch: map.branches.get(id)!, nodeId: n.id };
  }
  return { branch: map.branches.get(map.rootId)!, nodeId: map.rootId };
}
