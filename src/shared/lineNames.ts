import { moveNumber } from '@/domain/chess';
import { courseChapters, isOurTurn, pathTo } from '@/domain/tree';
import type { Line, RepNode, Repertoire } from '@/domain/types';
import { chapterLines } from './chapterLines';

export interface LineName {
  /** Chapter without the move some chapter names end in: "Austrian Attack". */
  chapter: string;
  /** The choices that set this line apart from the others in its chapter: "5.Nf3 6.Bd3", or "5.Nf3 … 8.d5 9.h3" when there are many. */
  moves: string;
  /** "Austrian Attack: 5.Nf3 6.Bd3". Unique within the chapter. */
  full: string;
  /** Positions in `line.sans` of those choices, for showing them in bold. */
  key: ReadonlySet<number>;
  /** How many of the line's moves lead up to the chapter and are common to all its lines. */
  stem: number;
}

const label = (n: RepNode) => `${moveNumber(n.ply)}${n.san}`;

/** "Austrian Attack: 4.f4" is "Austrian Attack", but "Main line: the race" stays whole. */
export const shortChapter = (name: string): string => name.replace(/:\s*(\d+\.+…?)?(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8])[+#]?$/, '');

const SHORT = 3;
/** The first of `moves` and the last ones, `n` in all. */
const shorten = (moves: string[], n: number) => (moves.length <= n ? moves.join(' ') : `${moves[0]} … ${moves.slice(1 - n).join(' ')}`);

const cache = new WeakMap<Line[], Map<string, LineName>>();

/**
 * Names for all lines of a level, by line id. Pass the whole list from `getLines`, also when only some are shown,
 * so that a line keeps its name while the list is searched or filtered.
 *
 * A name lists the moves where the chapter's lines part ways. Those are the opponent's choices, so the name
 * doesn't give away what the learner has to find. Two lines always part somewhere, which makes names unique.
 * Long names keep the first choice and as many of the last ones as it takes to stay unique.
 */
export function lineNames(rep: Repertoire, lines: Line[]): Map<string, LineName> {
  const held = cache.get(lines);
  if (held) return held;
  const names = new Map<string, LineName>();
  const chapters = new Map(courseChapters(rep).map((c) => [c.id, c]));
  for (const [id, group] of chapterLines(lines)) {
    const chapter = chapters.get(id);
    const stem = chapter ? pathTo(rep, chapter.nodeId).length : 0;
    // Moves after a transposition belong to another line, and don't set this one apart.
    const own = (l: Line) => l.nodeIds.slice(0, l.nodeIds.indexOf(l.id) + 1);
    const next = new Map<string, Set<string>>();
    for (const l of group) {
      own(l).forEach((n, i) => {
        const from = l.nodeIds[i - 1] ?? rep.rootId;
        next.set(from, (next.get(from) ?? new Set()).add(n));
      });
    }
    const keys = group.map((l) => {
      const key = own(l).flatMap((_, i) => (next.get(l.nodeIds[i - 1] ?? rep.rootId)!.size > 1 ? [i] : []));
      return key.length ? key : onlyLine(rep, l, stem);
    });
    const choices = group.map((l, g) => keys[g]!.map((i) => label(rep.nodes[l.nodeIds[i]!]!)));
    const chapterName = shortChapter(chapter?.name ?? rep.name);
    // How many lines would have each shortened name.
    const taken = new Map<string, number>();
    const longest = Math.max(...choices.map((c) => c.length));
    for (const c of choices) for (let n = SHORT; n < longest; n++) if (c.length > n) taken.set(shorten(c, n), (taken.get(shorten(c, n)) ?? 0) + 1);
    group.forEach((l, g) => {
      const all = choices[g]!;
      let n = SHORT;
      while (n < all.length && taken.get(shorten(all, n))! > 1) n++;
      const moves = shorten(all, n);
      names.set(l.id, { chapter: chapterName, moves, full: joinName(chapterName, moves), key: new Set(keys[g]), stem });
    });
  }
  cache.set(lines, names);
  return names;
}

/** A chapter with one line has nothing to compare it with: name the opponent's first move in it. */
function onlyLine(rep: Repertoire, line: Line, stem: number): number[] {
  const theirs = line.nodeIds.flatMap((n, i) => (isOurTurn(rep, rep.nodes[n]!) ? [i] : []));
  const at = theirs.find((i) => i >= stem) ?? theirs[theirs.length - 1] ?? line.nodeIds.length - 1;
  return at < 0 ? [] : [at];
}

function joinName(chapter: string, moves: string): string {
  if (!moves) return chapter;
  return `${chapter}${chapter.includes(':') ? ',' : ':'} ${moves}`;
}
